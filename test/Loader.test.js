import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const source = fileURLToPath(new URL("../", import.meta.url))

test("独立加载全部应用，校验规则与处理函数，并隔离异常模块", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-loader-"))
  const fixture = path.join(root, "plugins", "JiuLi-Plugin")
  const globals = ["logger", "Bot", "plugin", "segment", "setInterval"]
  const saved = new Map(globals.map(key => [key, globalThis[key]]))
  const timers = []
  t.after(async () => {
    for (const timer of timers) clearInterval(timer)
    for (const [key, value] of saved) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
    await fs.rm(root, { recursive: true, force: true })
  })
  await fs.mkdir(fixture, { recursive: true })
  for (const file of ["index.js", "Apps", "Model"]) {
    await fs.cp(path.join(source, file), path.join(fixture, file), { recursive: true })
  }
  await fs.symlink(await fs.realpath(path.join(source, "node_modules")), path.join(fixture, "node_modules"), "junction")
  await fs.writeFile(path.join(root, "package.json"), '{"type":"module"}')
  await fs.mkdir(path.join(root, "lib", "plugins"), { recursive: true })
  await fs.mkdir(path.join(root, "lib", "puppeteer"), { recursive: true })
  await fs.writeFile(path.join(root, "lib", "plugins", "plugin.js"), "export default globalThis.plugin")
  await fs.writeFile(path.join(root, "lib", "puppeteer", "puppeteer.js"), "export default {}")

  const errors = [], warnings = []
  globalThis.logger = {
    trace() {}, debug() {}, mark() {}, info() {}, yellow: s => s, green: s => s,
    warn: message => warnings.push(message), error: message => errors.push(message)
  }
  globalThis.plugin = class { constructor(config) { Object.assign(this, config) } }
  globalThis.segment = {}
  globalThis.setInterval = (...args) => {
    const timer = saved.get("setInterval")(...args)
    timers.push(timer)
    return timer
  }
  const download = () => {}
  globalThis.Bot = {
    adapter: [], makeForwardArray() {}, download,
    exec() { throw new Error("不应执行外部命令") }
  }

  const url = pathToFileURL(path.join(fixture, "index.js"))
  const { apps } = await import(url.href)
  const expected = (await fs.readdir(path.join(source, "Apps"))).filter(f => f.endsWith(".js")).map(f => f.slice(0, -3)).sort()
  assert.deepEqual(errors, [])
  assert.deepEqual(Object.keys(apps), expected)
  for (const [name, App] of Object.entries(apps)) {
    const instance = new App()
    for (const rule of instance.rule) {
      assert.doesNotThrow(() => new RegExp(rule.reg))
      assert.equal(typeof instance[rule.fnc], "function", name + "." + rule.fnc)
    }
  }
  assert.equal(Bot.download, download)
  assert.equal(await Bot.sleep(5000, Promise.resolve("ok")), "ok")
  const system = new apps.SystemInfo()
  system.e = { isMaster: false }
  assert.equal(await system.SystemBench(), false)
  assert.equal(system.rule.find(rule => rule.fnc === "SystemBench").permission, "master")

  await t.test("安装器区分缺少程序、超时和成功退出", async () => {
    const manager = new apps.PluginManager()
    const missing = await manager.runCommand(path.join(root, "missing-program"), [])
    assert.equal(missing.error.code, "ENOENT")
    const slow = await manager.runCommand(process.execPath, ["-e", "setTimeout(() => {}, 2000)"], { timeout: 50 })
    assert.match(slow.error.message, /超时.*50ms/)
    const normal = await manager.runCommand(process.execPath, ["--version"])
    assert.equal(normal.error, null)
    assert.equal(normal.stdout.trim(), process.version)
  })

  await fs.writeFile(path.join(fixture, "Apps", "Wrong.js"), "export const Other = true")
  await fs.writeFile(path.join(fixture, "Apps", "Broken.js"), "throw new Error('load failure')")
  const retry = await import(url.href + "?reload")
  assert.deepEqual(Object.keys(retry.apps), expected)
  assert.equal(errors.length, 2)
  assert.match(errors.join(" "), /Broken\.js/)
  assert.match(errors.join(" "), /Wrong\.js/)
  assert.match(warnings.at(-1), /2 个失败/)
})
