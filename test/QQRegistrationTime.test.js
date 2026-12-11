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
      bot, msg: "#QQ注册信息12345678", reply: async message => { replies.push(message) }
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
  for (const name of ["情侣SVIP", "情侣超级会员特权"]) {
    await t.test("ICQQ 命令显示目标账号明确开通的 " + name, async t => {
      const previousFetch = globalThis.fetch
      bot.getCookies = async () => "p_skey=offline-fixture"
      t.after(() => { delete bot.getCookies; globalThis.fetch = previousFetch })
      globalThis.fetch = async (url, options) => {
        if (new URL(url).hostname !== "club.vip.qq.com") return previousFetch(url, options)
        return { ok: true, json: async () => ({ code: 0, data: { comparePrivileges: [
          { guestName: "超级会员", guestIsVip: 1, guestLevel: 6 },
          { guestName: name, guestIsVip: 1, guestLevel: 1 },
          { guestName: "QQ情侣SVIP", guestIsVip: 0 },
          { guestName: "情侣SVIP权益" },
          { guestName: "情侣SVIP 领取", guestIsVip: 1 },
          { hostName: "情侣超级会员", hostIsVip: 1 }
        ] } }) }
      }
      let rendered
      globalThis.__jiuliTestScreenshot = async (_, data) => { rendered = data; return false }
      const replies = await invoke()
      const reply = replies[0][1]
      assert.deepEqual(rendered.businessBadges.map(item => item.label), ["超级会员 LV6", name + " LV1"])
      assert.ok(reply.includes("超级会员 LV6 | " + name + " LV1"))
      assert.doesNotMatch(reply, /QQ情侣SVIP|情侣SVIP权益|情侣SVIP 领取/)
      assert.equal(reply.split(" LV1").length - 1, 1)
    })
  }

  await t.test("情侣 SVIP 等级仅使用本权益明确返回的 V1–V10", async () => {
    const { parseConfirmedMemberships } = await import(pathToFileURL(path.join(fixture, "Model", "QQRegistrationTime.js")).href)
    for (const [guestLevel, want] of [
      ["10", "情侣SVIP LV10"],
      [undefined, "情侣SVIP（等级未返回）"],
      [true, "情侣SVIP（等级未返回）"],
      [0, "情侣SVIP（等级未返回）"],
      [11, "情侣SVIP（等级未返回）"]
    ]) {
      const { items } = parseConfirmedMemberships({ data: { comparePrivileges: [
        { guestName: "超级会员", guestIsVip: 1, guestLevel: 6 },
        { guestName: "情侣SVIP", guestIsVip: 1, guestLevel }
      ] } })
      assert.deepEqual(items, ["超级会员 LV6", want])
    }
  })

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
