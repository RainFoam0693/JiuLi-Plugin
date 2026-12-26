import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'

/** 判断实际发送渠道：原生 QQBot 或 Bili 已绑定的野收官发。 */
export function getOfficialRoute(e, type, bridgeData) {
  const adapter = e?.bot?.adapter?.name || e?.adapter_name
  if (adapter === 'QQBot') return { type: 'official', self: String(e.self_id) }
  if (!['ICQQ', 'OneBotv11', 'tanebi', 'Secluded'].includes(adapter) || !e.group_id) return null
  try {
    // 只读发送路由所需的配置，不加载 Bili 模块，避免触发其初始化和适配器修改。
    const config = bridgeData?.config || parse(fs.readFileSync(path.join(process.cwd(), 'plugins/Bili-Plugin/config/config.yaml'), 'utf8'))
    if ((type === 'button' && config.sikpbnt) || config.skipMsgType?.includes(type)) return null
    const bots = bridgeData?.bots || globalThis.Bot
    const self = String(config.QQBotid)
    if (bots?.[self]?.adapter?.name !== 'QQBot') return null
    const bindings = bridgeData?.bindings || JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/野兽官发/groupBindings.json'), 'utf8'))
    const binding = Object.entries(bindings).find(([key, value]) => key.startsWith(`${self}:`) && String(value) === String(e.group_id))
    if (!binding) return null
    return { type: 'bridge', self, group: binding[0] }
  } catch { return null }
}
