import assert from 'node:assert/strict'
import test from 'node:test'

test('搜 Q 和搜群', async t => {
  const saved = { plugin: globalThis.plugin, logger: globalThis.logger }
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  })
  globalThis.plugin = class {}
  globalThis.logger = { error() {} }
  const { SearchQQAndGroup } = await import('../Apps/SearchQQAndGroup.js')
  const app = new SearchQQAndGroup()
  const card = { app: 'test' }
  const invoke = async (bot, msg, isMaster = false) => {
    const replies = []
    await app.searchCard({ bot, msg, isMaster, reply: value => replies.push(value) })
    return replies
  }

  await t.test('ICQQ 使用原生接口，区分个人名片和群名片字段', async () => {
    const requests = []
    const bot = {
      adapter: { id: 'QQ', name: 'ICQQ' },
      sdk: { async sendOidbSvcTrpcTcp(cmd, body, flags) {
        requests.push({ cmd, body, flags })
        return cmd[0].endsWith('_4') ? { 2: card } : { 1: Buffer.from(JSON.stringify(card)) }
      } }
    }
    const expected = [{ type: 'json', data: JSON.stringify(card) }]
    assert.deepEqual(await invoke(bot, '#搜Q 12345'), expected)
    assert.deepEqual(await invoke(bot, '搜群67890'), expected)
    assert.deepEqual(requests[0].cmd, ['OidbSvcTrpcTcp.0x11ca_0', 4790, 0])
    assert.equal(requests[0].body[1], 12345)
    assert.deepEqual(requests[1].cmd, ['OidbSvcTrpcTcp.0x9409_4', 37897, 4])
    assert.equal(requests[1].body[1][2], '67890')
    assert.equal(requests[1].flags.nt_flag, 1)
    assert.deepEqual(await invoke(bot, '搜群聊记录'), [])
    assert.match((await invoke(bot, '搜q00001'))[0], /正确的号码/)
    assert.equal(requests.length, 2)
  })

  await t.test('NapCat 先校验搜群权限，再读取名片并过滤错误响应', async () => {
    const calls = []
    const bot = {
      adapter: { id: 'QQ', name: 'OneBotv11' },
      version: { app_name: 'NapCat.OneBot' },
      async sendApi(action, params) {
        calls.push([action, params])
        return { data: { arkJson: card } }
      }
    }
    assert.match((await invoke(bot, '搜群12345'))[0], /仅主人/)
    assert.equal(calls.length, 0)
    assert.deepEqual(await invoke(bot, '搜群12345', true), [{ type: 'json', data: JSON.stringify(card) }])
    assert.deepEqual(calls, [['ArkSharePeer', { group_id: '12345' }]])
    const [a, b, denied] = await Promise.all([
      invoke(bot, '搜群12345', true), invoke(bot, '搜群12345', true), invoke(bot, '搜群12345')
    ])
    assert.deepEqual(a, b)
    assert.match(denied[0], /仅主人/)
    assert.equal(calls.length, 2)
    bot.sendApi = async () => ({ data: { arkMsg: 'invalid' } })
    assert.match((await invoke(bot, '搜群12345', true))[0], /格式无效/)
    bot.sendApi = async () => ({ status: 'failed', retcode: 1404 })
    assert.match((await invoke(bot, '搜群12345', true))[0], /不支持 ArkSharePeer/)
  })
})
