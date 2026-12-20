// 移植自 Bili-Plugin/apps/搜Q和群.js，无需安装 Bili-Plugin。
import { createRequire } from 'node:module'

let protobuf
function getProtobuf(bot) {
  if (bot.icqq?.core?.pb) return bot.icqq.core.pb
  if (!protobuf) {
    const require = createRequire(new URL('../../ICQQ-Plugin/package.json', import.meta.url))
    protobuf = require('@icqqjs/icqq').core.pb
  }
  return protobuf
}

async function sendPacket(bot, cmd, body) {
  const pb = getProtobuf(bot)
  const data = Buffer.from(pb.encode(body))
  const client = bot.sdk || bot
  if (typeof client.sendUni === 'function') {
    return pb.decode(await client.sendUni(cmd, data))
  }
  if (typeof bot.sendApi !== 'function') throw new Error('当前适配器不支持发包')
  const app = bot.version?.app_name
  const hex = data.toString('hex')
  const response = app === 'LLOneBot'
    ? await bot.sendApi('send_pb', { cmd, hex })
    : await bot.sendApi(app === 'Lagrange.OneBot' ? '.send_packet' : 'send_packet', {
      cmd, command: cmd, data: hex,
    })
  const payload = response?.hex ?? response?.data?.hex ?? response?.data?.result ?? response?.data
  if (!payload) throw new Error('发包接口未返回数据')
  return pb.decode(typeof payload === 'string' ? Buffer.from(payload, 'hex') : payload)
}

function cardJson(value) {
  if (!value) throw new Error('未获取到名片，请检查号码或适配器支持情况')
  const card = typeof value === 'string' ? value
    : Buffer.isBuffer(value) || typeof value.toBuffer === 'function' ? value.toString()
      : JSON.stringify(value)
  JSON.parse(card)
  return card
}

export class SearchQQAndGroup extends plugin {
  constructor() {
    super({
      name: '搜Q和群',
      dsc: '通过 QQ 号或群号获取分享名片',
      event: 'message',
      priority: Number.MIN_SAFE_INTEGER,
      rule: [{ reg: '^搜(?:q|Q|群).*$', fnc: 'searchCard' }],
    })
  }

  async searchCard(e) {
    const bot = e.bot || globalThis.Bot?.[e.self_id]
    const isGroup = e.msg.startsWith('搜群')
    // 保留原插件权限：非 ICQQ 适配器的群名片仅主人可查询。
    if (bot?.adapter?.id !== 'QQ' || (isGroup && !e.isMaster && bot.adapter.name !== 'ICQQ')) {
      await e.reply('暂不支持：请使用 QQ 适配器；非 ICQQ 的搜群功能仅主人可用', true)
      return true
    }
    const id = e.msg.replace(/^搜(?:q|Q|群)/, '').trim()
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      await e.reply('请输入正确的号码，例如：搜q123456789 或 搜群123456789', true)
      return true
    }
    try {
      let card
      if (isGroup && bot.version?.app_name === 'NapCat.Onebot') {
        const response = await bot.sendApi('ArkSharePeer', { group_id: id })
        card = response?.data?.arkMsg || response?.data?.arkJson
      } else if (isGroup) {
        const response = await sendPacket(bot, 'OidbSvcTrpcTcp.0x9409_4', {
          1: 37897, 2: 4,
          4: { 1: { 1: 'group_info_share', 2: id, 3: 'ark_contact', 4: {}, 5: 1, 6: 0 } },
          12: 1,
        })
        card = response?.[4]?.[2]
      } else {
        const response = await sendPacket(bot, 'OidbSvcTrpcTcp.0x11ca_0', {
          1: 4790, 2: 0,
          4: { 1: Number(id), 3: `mqqapi://card/show_pslcard?src_type=internal&source=sharecard&version=1&uin=${id}` },
          12: 1,
        })
        card = response?.[4]?.[1]
      }
      await e.reply({ type: 'json', data: cardJson(card) })
    } catch (error) {
      logger.error('[搜Q和群]', error)
      await e.reply('获取名片失败，请检查号码是否正确、当前适配器是否支持发包，详情见日志', true)
    }
    return true
  }
}
