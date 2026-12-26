import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { promisify } from "node:util"
import { PluginRepositories } from "../Model/PluginRepositories.js"

const exec = promisify(execFile)
const git = (dir, ...args) => exec("git", ["-C", dir, ...args])
async function init(dir) {
  await fs.mkdir(dir, { recursive: true })
  await git(dir, "init", "--quiet")
  await git(dir, "remote", "add", "origin", "https://github.com/example/demo.git")
}

test("并发刷新共用扫描，无变化不启动 Git，外部变更仅重读受影响仓库", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-repos-"))
  const plugins = path.join(root, "plugins")
  const panel = new PluginRepositories(plugins, root)
  t.after(async () => {
    panel.close()
    await fs.rm(root, { recursive: true, force: true })
  })
  const a = path.join(plugins, "a"), b = path.join(plugins, "b")
  await Promise.all([init(root), init(a), init(b), fs.mkdir(path.join(plugins, "non-repo"), { recursive: true })])
  await fs.writeFile(path.join(root, "package.json"), '{"name":"机器人"}')
  const calls = new Set()
  const original = panel.git.bind(panel)
  panel.git = (dir, args) => { calls.add(dir); return original(dir, args) }

  const pending = panel.list()
  assert.equal(panel.list(), pending)
  const first = await pending
  assert.deepEqual(first.plugins.map(item => item.displayName), ["机器人", "a", "b"])
  assert.equal(calls.size, 3)
  calls.clear()
  assert.deepEqual(await panel.list(), first)
  assert.equal(calls.size, 0)
  await git(a, "remote", "set-url", "origin", "git@github.com:example/demo.git")
  const next = await panel.list()
  assert.deepEqual([...calls], [a])
  assert.ok(next.revision > first.revision)
  assert.equal(next.plugins[1].protocol, "ssh")
  assert.notEqual(next.plugins[1].version, first.plugins[1].version)
  await assert.rejects(panel.switch("a", "https", first.plugins[1].version), /仓库配置已变化/)
  await fs.rm(b, { recursive: true })
  assert.deepEqual((await panel.list()).plugins.map(item => item.name), ["__core__", "a"])
  calls.clear()
  await panel.list({ force: true })
  assert.equal(calls.size, 2)
  await fs.writeFile(path.join(root, "package.json"), '{"name":"新名称"}')
  assert.equal((await panel.list()).plugins[0].displayName, "新名称")
})
