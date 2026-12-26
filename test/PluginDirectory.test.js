import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { promisify } from "node:util"
import { beginPluginChange, stagePlugin } from "../Model/PluginDirectory.js"

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-install-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  return root
}

test("安装、换分支和卸载按路径互斥，其他目录可同时操作", () => {
  const release = beginPluginChange("plugins/demo")
  assert.throws(() => beginPluginChange(path.resolve("plugins/demo")), /正在操作/)
  beginPluginChange("plugins/another")()
  release()
  beginPluginChange("plugins/demo")()
})

test("下载失败只清理自己的临时目录，中途出现的同名目录和已有内容保持不变", async t => {
  const root = await workspace(t)
  const target = path.join(root, "demo")
  const create = async staged => {
    await fs.mkdir(staged)
    await fs.writeFile(path.join(staged, "file"), "new")
  }
  await assert.rejects(stagePlugin(target, async staged => {
    await create(staged)
    throw new Error("下载中断")
  }), /下载中断/)
  assert.deepEqual(await fs.readdir(root), [])
  await assert.rejects(stagePlugin(target, async staged => {
    await create(staged)
    await fs.mkdir(target)
    await fs.writeFile(path.join(target, "file"), "user")
  }), /已存在/)
  await assert.rejects(stagePlugin(target, () => assert.fail("不应重复下载")), /已存在/)
  assert.deepEqual(await fs.readdir(root), ["demo"])
  assert.equal(await fs.readFile(path.join(target, "file"), "utf8"), "user")
})

test("插件安装器从失败来源切换到本地仓库，完成后才对外显示，重复安装不重试", async t => {
  const root = await workspace(t)
  const source = fileURLToPath(new URL("../", import.meta.url))
  const pluginsDir = path.join(root, "plugins")
  const fixture = path.join(pluginsDir, "JiuLi-Plugin")
  const repo = path.join(root, "demo.git")
  const exec = promisify(execFile)
  await exec("git", ["init", "--quiet", "--bare", repo])
  await fs.mkdir(path.join(fixture, "config"), { recursive: true })
  await fs.mkdir(path.join(fixture, "Apps"))
  await fs.copyFile(path.join(source, "Apps/PluginManager.js"), path.join(fixture, "Apps/PluginManager.js"))
  await fs.cp(path.join(source, "Model"), path.join(fixture, "Model"), { recursive: true })
  await fs.symlink(await fs.realpath(path.join(source, "node_modules")), path.join(fixture, "node_modules"), "junction")
  await fs.writeFile(path.join(fixture, "config/PluginManager.yaml"), JSON.stringify({ pluginsDir }))
  await fs.writeFile(path.join(root, "package.json"), '{"type":"module"}')
  for (const module of ["plugins/plugin", "puppeteer/puppeteer"]) {
    const file = path.join(root, "lib", module + ".js")
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, "export default class {}")
  }
  const original = globalThis.logger
  t.after(() => { globalThis.logger = original })
  globalThis.logger = { mark() {}, warn() {}, error() {} }
  const { PluginManager } = await import(pathToFileURL(path.join(fixture, "Apps/PluginManager.js")))
  const manager = new PluginManager()
  const target = path.join(pluginsDir, "demo")
  const entry = { url: "https://github.com/example/demo" }
  const replies = []
  const event = { isMaster: true, reply: message => replies.push(message) }
  let attempts = 0
  manager.cloneSources = async () => {
    attempts++
    const concurrent = new PluginManager()
    concurrent.cloneSources = async () => { attempts++; return [] }
    await concurrent.installPluginEntry(event, entry)
    await concurrent.uninstallPlugin({ ...event, msg: "#卸载插件demo" })
    await concurrent.switchPluginBranch({ ...event, msg: "#插件换分支demo,main" })
    return [path.join(root, "missing.git"), repo]
  }
  const originalClone = manager.gitClone.bind(manager)
  manager.gitClone = async (...args) => {
    const result = await originalClone(...args)
    if (result.error) await fs.mkdir(args[1], { recursive: true })
    await assert.rejects(fs.stat(target), { code: "ENOENT" })
    return result
  }
  await manager.installPluginEntry(event, entry)
  assert.equal(replies.filter(message => message.includes("正在操作")).length, 3)
  assert.match(replies.join(" "), /下一个来源/)
  assert.match(replies.at(-1), /跳过依赖安装/)
  const remote = await exec("git", ["-C", target, "config", "--get", "remote.origin.url"])
  assert.equal(remote.stdout.trim(), entry.url + ".git")
  await manager.installPluginEntry(event, entry)
  assert.match(replies.at(-1), /已存在/)
  await manager.installPluginEntry(event, { url: "https://github.com/example/config" })
  assert.match(replies.at(-1), /保留目录/)
  assert.equal(attempts, 1)
  assert.deepEqual((await fs.readdir(pluginsDir)).sort(), ["JiuLi-Plugin", "demo"])
})
