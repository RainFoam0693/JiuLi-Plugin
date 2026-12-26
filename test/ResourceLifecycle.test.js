import assert from "node:assert/strict"
import test from "node:test"
import QRCode from "qrcode"
import { VerificationStore } from "../Model/VerificationStore.js"
import { withRenderSlot } from "../Model/RenderSlot.js"
import WaveParser from "../Model/WavsQRParser.js"
import AvatarQR from "../Model/QRcode.js"

test("验证记录只可领取一次，覆盖、到期与读取时释放定时器", t => {
  const original = { setTimeout, clearTimeout }
  const clock = Date.now
  t.after(() => { Object.assign(globalThis, original); Date.now = clock })
  const timers = new Set()
  globalThis.setTimeout = (callback, delay) => {
    assert.equal(delay, 60000)
    timers.add(callback)
    return callback
  }
  globalThis.clearTimeout = timer => timers.delete(timer)
  const store = new VerificationStore()
  store.set("a", 1)
  store.set("a", 2)
  assert.equal(timers.size, 1)
  assert.equal(store.take("a"), 2)
  assert.equal(store.take("a"), undefined)
  assert.equal(timers.size, 0)
  store.set("b", 3)
  for (const expire of timers) expire()
  assert.equal(store.take("b"), undefined)
  store.set("c", 4)
  Date.now = () => clock() + 60001
  assert.equal(store.take("c"), undefined)
})

test("并发截图的 HTML 文件名不重复，渲染失败后可复用", async () => {
  let done
  const pending = new Promise(resolve => { done = resolve })
  const first = withRenderSlot(async id => { await pending; return id })
  const second = await withRenderSlot(id => id)
  done()
  const id = await first
  assert.notEqual(id, second)
  await assert.rejects(withRenderSlot(() => { throw new Error("failed") }))
  assert.equal(await withRenderSlot(slot => slot), id)
})

test("大量卡片最多同时渲染三张，队列按顺序接替并从异常中恢复", async () => {
  const active = new Set(), order = []
  let peak = 0
  const jobs = Array.from({ length: 15 }, (_, i) => withRenderSlot(async id => {
    assert.equal(active.has(id), false)
    active.add(id)
    peak = Math.max(peak, active.size)
    order.push(i)
    await new Promise(resolve => setImmediate(resolve))
    active.delete(id)
    if (i === 2) throw new Error("截图失败")
    return i
  }))
  const result = await Promise.allSettled(jobs)
  assert.equal(peak, 3)
  assert.deepEqual(order, jobs.map((_, i) => i))
  assert.equal(result[2].reason.message, "截图失败")
  assert.equal(result.filter(job => job.status === "fulfilled").length, 14)
  assert.equal(active.size, 0)
})

test("扫码模块直接从本地 WASM 解码，头像不可用时仍能生成图片", async t => {
  const original = { fetch: globalThis.fetch, logger: globalThis.logger }
  t.after(() => Object.assign(globalThis, original))
  globalThis.logger = { error() {}, mark() {}, warn() {} }
  let requests = 0
  globalThis.fetch = async () => { requests++; throw new Error("offline") }
  const source = await QRCode.toBuffer("local-fixture", { width: 360 })
  const parser = new WaveParser()
  assert.equal((await parser.parse(source)).data, "local-fixture")
  assert.equal(requests, 0)
  const avatar = await AvatarQR.getloginqrcode("local-test", { bot: { pickFriend: () => ({ getAvatarUrl: () => "https://example.org" }) } })
  assert.equal(avatar.code, 0)
  assert.match(avatar.data.base64, /^base64:\/\//)
  assert.equal(requests, 1)
})
