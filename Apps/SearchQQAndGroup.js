// 移植自 Bili-Plugin/apps/搜Q和群.js，无需安装 Bili-Plugin。
import { createRequire } from 'node:module'
import { queryOnce, QQQueryTimeout } from '../Model/QQQuery.js'

const searchRule = /^#?搜([qQ群])\s*(\d*)\s*$/
class CardError extends Error {}

const require = createRequire(new URL('../../ICQQ-Plugin/package.json', import.meta.url))
function getProtobuf(bot) {
  if (bot.icqq?.core?.pb) return bot.icqq.core.pb
  for (const name of ['@icqqjs/icqq', 'icqq']) {
    try {
      return require(name).core.pb
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') throw error
    }
  }
  throw new CardError('当前环境缺少 ICQQ 编解码组件，无法查询名片')
}

async function callApi(bot, action, params) {
  if (typeof bot.sendApi !== 'function') throw new CardError('当前适配器不支持查询名片')
  try {
    const response = await bot.sendApi(action, params)
    if (response?.status === 'failed' || (response?.retcode != null && ![0, 1].includes(Number(response.retcode)))) {
      throw Object.assign(new Error('名片接口调用失败'), { retcode: response.retcode })
    }
    return response?.data ?? response
  } catch (error) {
    if ([404, 1404].includes(Number(error?.error?.retcode ?? error?.retcode))) {
      throw new CardError(`当前适配器不支持 ${action} 接口`)
    }
    throw error
  }
}

async function sendOneBotPacket(bot, cmd, data) {
  const app = String(bot.version?.app_name || '').toLowerCase()
  const hex = data.toString('hex')
  let result
  if (app === 'llonebot') {
    result = await callApi(bot, 'send_pb', { cmd, hex })
  } else if (app === 'lagrange.onebot') {
    result = await callApi(bot, '.send_packet', { cmd, command: cmd, data: hex })
  } else {
    result = await callApi(bot, 'send_packet', { cmd, data: hex, rsp: true })
  }
  const payload = result?.hex ?? result?.result ?? result
  if (payload instanceof Uint8Array && payload.length) return Buffer.from(payload)
  if (typeof payload !== 'string' || !/^(?:[0-9a-f]{2})+$/i.test(payload)) {
    throw new CardError('适配器没有返回有效的名片数据')
  }
  return Buffer.from(payload, 'hex')
}

async function queryCard(bot, id, isGroup) {
  if (isGroup && /^napcat(?:\.onebot)?$/i.test(bot.version?.app_name)) {
    const data = await callApi(bot, 'ArkSharePeer', { group_id: id })
    return data?.arkMsg || data?.arkJson
  }

  // 个人名片原协议的包内服务号为 4790，不能从命令名 0x11ca 直接推算。
  const cmd = isGroup ? 'OidbSvcTrpcTcp.0x9409_4' : 'OidbSvcTrpcTcp.0x11ca_0'
  const service = isGroup ? 37897 : 4790
  const method = isGroup ? 4 : 0
  const body = isGroup
    ? { 1: { 1: 'group_info_share', 2: id, 3: 'ark_contact', 4: {}, 5: 1, 6: 0 } }
    : { 1: Number(id), 3: `mqqapi://card/show_pslcard?src_type=internal&source=sharecard&version=1&uin=${id}` }
  const field = isGroup ? 2 : 1
  const client = bot.sdk || bot
  // ICQQ 自带接口会封装请求、检查返回码并解出响应体。
  if (typeof client.sendOidbSvcTrpcTcp === 'function') {
    const response = await client.sendOidbSvcTrpcTcp([cmd, service, method], body, { nt_flag: 1 })
    return response?.[field]
  }
  if (typeof client.sendUni !== 'function' && typeof bot.sendApi !== 'function') {
    throw new CardError('当前适配器不支持查询名片')
  }
  const pb = getProtobuf(bot)
  const packet = Buffer.from(pb.encode({ 1: service, 2: method, 4: body, 12: 1 }))
  const payload = typeof client.sendUni === 'function'
    ? await client.sendUni(cmd, packet)
    : await sendOneBotPacket(bot, cmd, packet)
  const response = pb.decode(payload)
  if (response?.[3]) throw new Error(`名片查询返回错误码 ${response[3]}`)
  return response?.[4]?.[field]
}

function cardJson(value) {
  if (!value) throw new CardError('未查到名片，请检查号码是否正确')
  const raw = value.toBuffer?.() ?? value
  const text = raw instanceof Uint8Array ? Buffer.from(raw).toString() : raw
  let card = text
  if (typeof text === 'string') {
    try {
      card = JSON.parse(text)
    } catch {
      throw new CardError('适配器返回的名片格式无效')
    }
  }
  if (!card || typeof card !== 'object' || Array.isArray(card) || !Object.keys(card).length) {
    throw new CardError('适配器返回的名片格式无效')
  }
  return typeof text === 'string' ? text : JSON.stringify(card)
}

export class SearchQQAndGroup extends plugin {
  constructor() {
    super({
      name: '搜Q和群',
      dsc: '通过 QQ 号或群号获取分享名片',
      event: 'message',
      priority: Number.MIN_SAFE_INTEGER,
      rule: [{ reg: searchRule, fnc: 'searchCard' }],
    })
  }

  async searchCard(e) {
    const match = searchRule.exec(e.msg)
    if (!match) return false
    const [, kind, id] = match
    const isGroup = kind === '群'
    const bot = e.bot || globalThis.Bot?.[e.self_id]
    if (bot?.adapter?.id !== 'QQ') {
      await e.reply('请使用 QQ 适配器查询名片', true)
      return true
    }
    if (isGroup && !e.isMaster && bot.adapter.name !== 'ICQQ') {
      await e.reply('非 ICQQ 适配器的搜群功能仅主人可用', true)
      return true
    }
    if (!id || id.startsWith('0') || !Number.isSafeInteger(Number(id))) {
      await e.reply('请输入正确的号码，例如：搜q123456789 或 搜群123456789', true)
      return true
    }
    try {
      const card = await queryOnce(bot, `${isGroup ? 'group' : 'user'}:${id}`, async () =>
        cardJson(await queryCard(bot, id, isGroup)))
      const result = await e.reply({ type: 'json', data: card })
      const failure = result?.error ?? result?.err
      if (result === false || (Array.isArray(failure) ? failure.length : failure)) {
        throw new CardError('已查到名片，但发送失败，请稍后重试')
      }
    } catch (error) {
      logger.error('[搜Q和群]', error?.message || '接口调用失败')
      const message = error instanceof CardError || error instanceof QQQueryTimeout ? error.message : '名片查询或发送失败，请稍后重试'
      await e.reply(message, true)
    }
    return true
  }
}
