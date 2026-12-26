import assert from "node:assert/strict"
import test from "node:test"
import {
  getInstallerRoute, inspectInstallerCallback, installedButtons,
  managerMenu, searchButtons, installationModal
} from "../Model/InstallerButtons.js"
import { installCodeRewrite, officialRoute, rewriteCodeMessage } from "../Model/CodeMessageRewrite.js"
import { buildMarketPage, buildInstalledPage } from "../Model/PluginSearch.js"

const event = { adapter_name: "QQBot", isMaster: true, self_id: "bot", user_id: "bot:user", group_id: "group" }
const entries = Array.from({ length: 14 }, (_, i) => ({ pathname: "plugin" + i, url: "https://github.com/demo/plugin" + i }))
const click = (button, extra) => inspectInstallerCallback({ ...event, msg: button.callback, sub_type: "callback", ...extra })

test("市场与搜索使用不同的翻页回调，操作按钮与当前页序号一致", () => {
  const data = buildMarketPage(entries, 2)
  const rows = searchButtons(event, data, entries, "")
  assert.deepEqual(rows.map(row => row.length), [2, 2, 2, 2, 3])
  assert.equal(rows[0][0].text, "安装 07")
  assert.equal(rows[0][0].QQBot.action.data, rows[0][0].callback)
  assert.equal(click(rows[0][0], { user_id: "bot:other" }).reason, "foreign")
  assert.deepEqual(click(rows[0][0]).action, { type: "install", url: entries[6].url })
  assert.equal(click(rows[0][0]).allowed, false)
  assert.deepEqual(click(rows[3][1]).action, { type: "list", page: 3 })
  const search = searchButtons(event, data, entries, "demo")
  assert.deepEqual(click(search[3][0]).action, { type: "search", keyword: "demo", page: 1 })
  const installed = installedButtons(event, buildInstalledPage(entries, 2), entries, ["plugin6"])
  assert.equal(installed[0][0].text, "卸载 08")
  assert.deepEqual(click(installed[0][0]).action, { type: "uninstall", name: "plugin7" })
  assert.deepEqual(click(installed[3][0]).action, { type: "installed", page: 1 })
})

test("非主人和身份缺失时不创建按钮，超时回调失效，弹窗保持长度限制", t => {
  assert.deepEqual(managerMenu({ ...event, isMaster: false }), [])
  assert.deepEqual(managerMenu({ ...event, user_id: undefined }), [])
  const original = Date.now
  t.after(() => { Date.now = original })
  const button = managerMenu(event)[0][0]
  Date.now = () => original() + 20 * 60 * 1000
  assert.equal(click(button).reason, "expired")
  const modal = installationModal("https://example.org " + "测试".repeat(100))
  assert.ok(modal.content.length <= 40)
  assert.doesNotMatch(modal.content, /https/)
})

test("绑定群的按钮与 Markdown 分别遵循对应开关", () => {
  const e = { adapter_name: "ICQQ", group_id: 42 }
  const bridge = {
    config: { QQBotid: "A", sikpbnt: true },
    bots: { A: { adapter: { name: "QQBot" } } },
    bindings: { "A:group": 42 }
  }
  assert.equal(officialRoute(e, bridge), true)
  assert.equal(getInstallerRoute(e, bridge), null)
  bridge.config = { QQBotid: "A", skipMsgType: ["markdown"] }
  assert.equal(officialRoute(e, bridge), false)
  assert.deepEqual(getInstallerRoute(e, bridge), { type: "bridge", self: "A", group: "A:group" })
  assert.equal(getInstallerRoute({ ...e, group_id: 43 }, bridge), null)
})

test("重复初始化复用单个定时器，只有 QQBot 发送纯兑换码时进行改写", t => {
  const original = globalThis.setInterval
  t.after(() => { globalThis.setInterval = original })
  let count = 0
  globalThis.setInterval = () => { count++; return { unref() {} } }
  const sendMsg = function (_, pick, message) { return [this.name, message] }
  const official = { name: "QQBot", sendMsg }
  const other = { name: "ICQQ", sendMsg }
  const bot = { adapter: [official, other] }
  installCodeRewrite(bot)
  installCodeRewrite(bot)
  assert.equal(count, 1)
  const text = "兑换码：abc123\n奖励：测试"
  assert.equal(official.sendMsg(null, null, text)[1][0].type, "markdown")
  assert.deepEqual(other.sendMsg(null, null, text), ["ICQQ", text])
  assert.equal(rewriteCodeMessage([text, { type: "image" }]), null)
})
