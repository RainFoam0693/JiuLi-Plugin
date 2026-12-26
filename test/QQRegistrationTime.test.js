import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import { getTargetQQ, QQ_REGISTRATION_RULE, queryQQArchive, supportsQQArchive } from "../Model/QQRegistrationTime.js"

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
  for (const entry of ["Apps/QQRegistrationTime.js", "Model/QQRegistrationTime.js", "Model/CardData.js", "Model/latency.js", "Model/Background.js", "Model/ImageDownload.js", "Model/QQQuery.js", "Model/RenderSlot.js"]) {
    await fs.copyFile(path.join(source, entry), path.join(fixture, entry))
  }
  await fs.writeFile(path.join(fixture, "Resources", "Code", "bg", "fallback.png"), "local")
  globalThis.logger = { debug () {}, warn () {}, error () {} }
  globalThis.plugin = class {}
  globalThis.segment = { image: file => ({ type: "image", file }) }

  const { QQRegistrationTime } = await import(pathToFileURL(path.join(fixture, "Apps", "QQRegistrationTime.js")).href)
  const bot = { adapter: { name: "ICQQ" }, getProfile: async () => ({ nickname: "测试用户", regTimestamp: 1700000000 }) }
  const invoke = async (event = {}) => {
    const replies = []
    await new QQRegistrationTime().queryQQProfile({
      bot, msg: "#QQ注册信息12345678", ...event, reply: async message => { replies.push(message) }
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
  await t.test("群聊与主人私聊同时查同一账号时，截图文件和备注各自独立", async () => {
    const friendBot = { ...bot, fl: new Map([[12345678, { remark: "私人备注" }]]) }
    const files = new Map()
    globalThis.__jiuliTestScreenshot = async (_, data) => {
      files.set(data.saveId, data.relationship)
      await new Promise(resolve => setImmediate(resolve))
      return files.get(data.saveId)
    }
    const [group, owner] = await Promise.all([false, true].map(isPrivate =>
      invoke({ bot: friendBot, isPrivate, isMaster: true })))
    assert.equal(files.size, 2)
    assert.deepEqual(group, ["机器人好友"])
    assert.match(owner[0], /私人备注/)
  })
  await t.test("图片和文字仅在主人私聊时显示好友备注", async () => {
    const friendBot = { ...bot, fl: new Map([[12345678, { remark: "私人备注" }]]) }
    let rendered
    globalThis.__jiuliTestScreenshot = async (_, data) => { rendered = data; return false }
    for (const [message_type, isMaster, visible] of [
      ["group", true, false], ["private", false, false], ["private", true, true]
    ]) {
      const [reply] = await invoke({ bot: friendBot, message_type, isMaster })
      assert.equal(rendered.relationship.includes("私人备注"), visible)
      assert.equal(reply[1].includes("私人备注"), visible)
    }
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
      assert.deepEqual(rendered.businessBadges.map(item => item.label), ["超级会员 LV6", name])
      assert.ok(reply.includes("超级会员 LV6 | " + name))
      assert.doesNotMatch(reply, /QQ情侣SVIP|情侣SVIP权益|情侣SVIP 领取/)
      assert.equal(reply.split(" LV1").length - 1, 0)
    })
  }

    await t.test("情侣 SVIP 不显示等级，其他特权保留等级", async () => {
    const { parseConfirmedMemberships } = await import(pathToFileURL(path.join(fixture, "Model", "QQRegistrationTime.js")).href)
    for (const [guestLevel, want] of [
      ["10", "情侣SVIP"],
      [undefined, "情侣SVIP"],
      [true, "情侣SVIP"],
      [0, "情侣SVIP"],
      [11, "情侣SVIP"]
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

test("优先使用明确输入的 QQ 号，缺省时依次使用 @ 和发送者", () => {
  const event = { at: ["all", 56789], user_id: 67890 }
  assert.equal(getTargetQQ(event, "#QQ注册信息12345".match(QQ_REGISTRATION_RULE)), 12345)
  assert.equal(getTargetQQ(event, "#QQ注册时间123".match(QQ_REGISTRATION_RULE)), null)
  assert.equal(getTargetQQ(event, "#QQ注册".match(QQ_REGISTRATION_RULE)), 56789)
  assert.equal(getTargetQQ({ user_id: 67890 }, "#QQ注册".match(QQ_REGISTRATION_RULE)), 67890)
})

test("ICQQ 从原型上的协议字段补查注册时间，仅合并目标账号的缺失资料", async () => {
  const profile = (uin, fields) => Object.create({ 3: uin, 2: Object.create(fields) })
  const field = (id, value) => Object.create({ 1: id, 2: value })
  const bot = {
    adapter: { name: "ICQQ" },
    sdk: {
      getProfile: async () => ({ nickname: "首选昵称", level: 0, regTimestamp: 0 }),
      sendOidbSvcTrpcTcp: async () => Object.create({ 1: [
        profile(23456, { 1: field(20026, 1700000000) }),
        profile(12345, { 1: field(20026, 1600000000), 2: [
          field(20002, "备用昵称"), field(20004, "广东"), field(20020, "深圳")
        ] })
      ] })
    }
  }
  const data = await queryQQArchive(bot, 12345)
  assert.equal(data.registrationTime, "2020-09-13 20:26:40")
  assert.equal(data.nickname, "首选昵称")
  assert.equal(data.location, "广东 · 深圳")
  assert.equal(data.level, "LV0")
})

test("ICQQ 已有有效注册时间时跳过补查，备用接口缺数据时仍可显示昵称", async () => {
  let requests = 0
  const bot = {
    adapter: { name: "ICQQ" },
    getProfile: async () => ({ nickname: "测试", regTimestamp: 1600000000000 }),
    sendOidbSvcTrpcTcp: async () => { requests++; return {} }
  }
  assert.equal((await queryQQArchive(bot, 12345)).registrationTime, "2020-09-13 20:26:40")
  assert.equal(requests, 0)
  bot.getProfile = async () => ({ uin: 12345, nickname: "测试" })
  const partial = await queryQQArchive(bot, 12345)
  assert.equal(requests, 1)
  assert.equal(partial.nickname, "测试")
  assert.equal(partial.registrationTime, "协议未返回")
})

test("识别可查询的 OneBot 接口，排除只有通用 sendApi 的其他适配器", async () => {
  assert.equal(supportsQQArchive({ adapter: { name: "OneBotv11" } }), false)
  assert.equal(supportsQQArchive({ adapter: { name: "Milky" }, sendApi () {} }), false)
  assert.equal(supportsQQArchive({ getStrangerInfo () {} }), true)
  const bot = {
    adapter: { name: "OneBotv11" },
    sendApi: async (action, params) => {
      assert.equal(action, "get_stranger_info")
      assert.equal(params.user_id, 12345)
      return { retcode: 0, data: { nickname: "测试", reg_time: 1600000000 } }
    }
  }
  assert.equal(supportsQQArchive(bot), true)
  assert.equal((await queryQQArchive(bot, 12345)).registrationTime, "2020-09-13 20:26:40")
})

test("同一时间同一目标只查一次，群聊和私聊按各自权限展示备注", async () => {
  let calls = 0
  const bot = {
    adapter: { name: "ICQQ" },
    fl: new Map([[12345, { remark: "私聊备注" }]]),
    async getProfile(target) {
      calls++
      return { nickname: "用户" + target, regTimestamp: 1600000000 }
    }
  }
  const [privateData, publicData, other] = await Promise.all([
    queryQQArchive(bot, 12345, { showRemark: true }),
    queryQQArchive(bot, 12345),
    queryQQArchive(bot, 56789)
  ])
  assert.equal(calls, 2)
  assert.match(privateData.relationship, /私聊备注/)
  assert.equal(publicData.relationship, "机器人好友")
  assert.equal(other.nickname, "用户56789")
  await queryQQArchive(bot, 12345)
  assert.equal(calls, 3)
})

test("状态查询超时仍显示基础资料，异常等级不展开成大量徽章", async t => {
  const original = globalThis.setTimeout
  t.after(() => { globalThis.setTimeout = original })
  globalThis.setTimeout = (fn, ms, ...args) => original(fn, ms === 3500 ? 5 : ms, ...args)
  const bot = {
    adapter: { name: "ICQQ" },
    getStatusInfo: () => new Promise(() => {}),
    getProfile: async () => ({ nickname: "测试", level: 2 ** 40, regTimestamp: 1600000000 })
  }
  const data = await queryQQArchive(bot, 12345)
  assert.equal(data.nickname, "测试")
  assert.equal(data.status, "协议未返回")
  assert.deepEqual(data.levelBadges, [])
})

test("查询超时后可以重试，两个机器人账号的请求相互隔离", async t => {
  const original = globalThis.setTimeout
  t.after(() => { globalThis.setTimeout = original })
  globalThis.setTimeout = (fn, ms, ...args) => original(fn, ms === 12000 ? 10 : ms, ...args)
  const bot = { getStrangerInfo: () => new Promise(() => {}) }
  const other = { getStrangerInfo: async () => ({ nickname: "other" }) }
  const slow = queryQQArchive(bot, 12345)
  assert.equal((await queryQQArchive(other, 12345)).nickname, "other")
  await assert.rejects(slow, /超时/)
  bot.getStrangerInfo = async () => ({ nickname: "retry" })
  assert.equal((await queryQQArchive(bot, 12345)).nickname, "retry")
})
