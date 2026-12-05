import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const source = fileURLToPath(new URL("../", import.meta.url))

test("QQ 账号档案：图片成功、截图失败降级和背景下载超时", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-qq-test-"))
  const fixture = path.join(root, "plugins", "JiuLi-Plugin")
  const saved = Object.fromEntries(["fetch", "logger", "plugin", "segment", "setTimeout"].map(key => [key, globalThis[key]]))
  t.after(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
    delete globalThis.__jiuliTestScreenshot
    await fs.rm(root, { recursive: true, force: true })
  })
  await fs.mkdir(path.join(fixture, "Apps"), { recursive: true })
  await fs.mkdir(path.join(fixture, "Model"))
  await fs.mkdir(path.join(fixture, "Resources", "Code", "bg"), { recursive: true })
  await fs.mkdir(path.join(root, "lib", "puppeteer"), { recursive: true })
  await fs.writeFile(path.join(root, "package.json"), '{"type":"module"}')
  await fs.writeFile(path.join(root, "lib", "puppeteer", "puppeteer.js"),
    "export default { screenshot: (...args) => globalThis.__jiuliTestScreenshot(...args) }")
  for (const entry of ["Apps/QQRegistrationTime.js", "Model/QQRegistrationTime.js", "Model/CardData.js", "Model/latency.js"]) {
    await fs.copyFile(path.join(source, entry), path.join(fixture, entry))
  }
  await fs.writeFile(path.join(fixture, "Resources", "Code", "bg", "fallback.png"), "local")
  globalThis.logger = { debug () {}, warn () {}, error () {} }
  globalThis.plugin = class {}
  globalThis.segment = { image: file => ({ type: "image", file }) }

  const { QQRegistrationTime } = await import(pathToFileURL(path.join(fixture, "Apps", "QQRegistrationTime.js")).href)
  const bot = { adapter: { name: "ICQQ" }, getProfile: async () => ({ nickname: "测试用户", regTimestamp: 1700000000 }) }
  const invoke = async () => {
    const replies = []
    await new QQRegistrationTime().queryQQProfile({
      bot, msg: "#QQ注册时间12345678", reply: async message => { replies.push(message) }
    })
    return replies
  }
  const imageResponse = arrayBuffer => ({ ok: true, headers: { get: () => "image/png" }, arrayBuffer })
  globalThis.fetch = async url => url === "https://baidu.com" ? {} : imageResponse(async () => Uint8Array.of(1))

  await t.test("渲染返回图片时原样回复", async () => {
    const image = { type: "image", file: "test.png" }
    globalThis.__jiuliTestScreenshot = async () => image
    assert.deepEqual(await invoke(), [image])
  })
  for (const [name, screenshot] of [
    ["返回 false", async () => false],
    ["抛出异常", async () => { throw new Error("test render failure") }]
  ]) {
    await t.test("渲染" + name + "时回退为档案文字", async () => {
      globalThis.__jiuliTestScreenshot = screenshot
      const replies = await invoke()
      assert.equal(replies.length, 1)
      assert.ok(Array.isArray(replies[0]))
      assert.match(replies[0][1], /昵称：测试用户/)
    })
  }
  await t.test("收到背景响应头但图片正文卡住时，重试后使用本地背景", async () => {
    globalThis.setTimeout = (cb, ms, ...args) => saved.setTimeout(cb, ms === 3000 ? 5 : ms === 500 ? 1 : ms, ...args)
    let requests = 0
    globalThis.fetch = async (url, { signal }) => {
      if (url === "https://baidu.com") return {}
      requests++
      return imageResponse(() => new Promise((resolve, reject) => {
        const failSafe = saved.setTimeout(() => resolve(new TextEncoder().encode("remote")), 40)
        signal.addEventListener("abort", () => {
          clearTimeout(failSafe)
          reject(new Error("aborted"))
        }, { once: true })
      }))
    }
    let background
    globalThis.__jiuliTestScreenshot = async (_, options) => {
      background = options.bgData
      return { type: "image", file: "test.png" }
    }
    await invoke()
    assert.equal(background, "data:image/png;base64,bG9jYWw=")
    assert.equal(requests, 3)
  })
})
