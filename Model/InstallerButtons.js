import { randomBytes } from 'node:crypto'
import { getOfficialRoute } from './OfficialRoute.js'

const callbacks = new Map()
const TTL = 20 * 60 * 1000
const EXPIRED_RETENTION = 60 * 60 * 1000
const MAX_CALLBACKS = 1500
const PREFIX = '#JLPM:'

export function getInstallerRoute(e, bridgeData) {
  return getOfficialRoute(e, 'button', bridgeData)
}

export function isOfficialQQBot(e) {
  return Boolean(getInstallerRoute(e))
}

/** 使用 SDK 身份，不把 toQQUin 映射后的数字 QQ 与原生 openid 混用。 */
function callbackOwner(e) {
  const raw = e?.sender?.openid || e?.sender?.user_openid || e?.openid || e?.raw?.operator_id || e?.sender?.raw_user_id
  if (raw) return { id: String(raw), stable: true }
  const id = String(e.user_id ?? '')
  const prefix = `${e.self_id}${e?.bot?.adapter?.sep || ':'}`
  if (id.startsWith(prefix)) return { id: id.slice(prefix.length), stable: true }
  return { id, stable: !/^\d+$/.test(id) }
}

function contextKey(e) {
  return JSON.stringify([String(e.self_id), callbackOwner(e).id, String(e.group_id || e.channel_id || e.guild_id || 'private')])
}

/** 腾讯 botgo Modal 约束：正文最多40字符、无URL；按钮文字最多4字符。 */
export function installationModal(name, uninstall = false) {
  const prefix = uninstall ? '卸载「' : '安装「'
  const suffix = uninstall ? '」？将删除插件目录。' : '」？将下载插件并安装依赖。'
  const budget = 40 - prefix.length - suffix.length
  const label = String(name || '此插件')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/\b[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/\S*)?/gi, '')
    .replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s*[（(][^（）()]*[）)]\s*$/u, '')
    .replace(/\s+/g, ' ').trim() || '此插件'
  let short = ''
  for (const char of label) {
    if (short.length + char.length > budget - 1) break
    short += char
  }
  if (short !== label) short += '…'
  return { content: `${prefix}${short}${suffix}`, confirm_text: uninstall ? '卸载' : '安装', cancel_text: '取消' }
}

/** 一张卡片只解析一次路由、账号和有效期，所有按钮共享这份快照。 */
function buttonFactory(e) {
  if (!e?.isMaster) return null
  const route = getInstallerRoute(e)
  if (!route) return null
  const owner = callbackOwner(e)
  if (!owner.id && route.type !== 'bridge') return null
  const now = Date.now()
  // Map 按创建时间排列，遇到仍在保留期内的记录即可停止。
  for (const [key, value] of callbacks) {
    if (value.expires + EXPIRED_RETENTION > now) break
    callbacks.delete(key)
  }
  const context = {
    ownerId: owner.stable ? owner.id : '',
    ownerStable: owner.stable,
    self: String(e.self_id),
    scope: contextKey(e),
    bridge: route.type === 'bridge' ? route : null,
    expires: now + TTL
  }
  return (text, action, options) => makeButton(context, text, action, options)
}

export function callbackButton(e, text, action, options) {
  return buttonFactory(e)?.(text, action, options) ?? null
}

function makeButton(context, text, action, options = {}) {
  while (callbacks.size >= MAX_CALLBACKS) callbacks.delete(callbacks.keys().next().value)
  const token = randomBytes(12).toString('hex')
  callbacks.set(token, { ...context, action })
  const data = `${PREFIX}${token}`
  return {
    text, clicked_text: text, callback: data,
    type: 1,
    // 强制原生 interaction 回调，避免 QQBot 的 toCallback=false 将其变为发消息按钮。
    // button_data 由 QQBot 适配器还原为内部回调入口；不会发送聊天指令。
    QQBot: {
      action: {
        type: 1,
        data,
        unsupport_tips: '请发送 #插件列表 或 #搜索插件',
        enter: false,
        reply: false
      }
    },
    style: options.style ?? 0,
    ...(options.installName ? { modal: installationModal(options.installName) } : {}),
    ...(options.uninstallName ? { modal: installationModal(options.uninstallName, true) } : {})
  }
}


export function inspectInstallerCallback(e) {
  const deny = reason => ({ allowed: false, action: null, reason })
  if ((e?.bot?.adapter?.name || e?.adapter_name) !== 'QQBot' || e.sub_type !== 'callback') return deny('invalid')
  const match = /^#JLPM:([a-f0-9]{24})$/.exec(e.msg || '')
  if (!match) return deny('invalid')
  const record = callbacks.get(match[1])

  if (!record) return deny('invalid')

  if (record.bridge) {
    if (!e.isMaster || String(e.self_id) !== record.bridge.self || String(e.group_id) !== record.bridge.group) return deny('foreign')
  } else if (!isButtonOwner(record, e)) {

    return deny('foreign')
  }

  if (record.expires <= Date.now()) return deny('expired')
  // 安装和卸载按钮只执行一次，防止连点重复操作。
  if (['install', 'uninstall'].includes(record.action.type)) callbacks.delete(match[1])
  return { allowed: true, action: record.action, reason: 'ok' }
}

function isButtonOwner(record, e) {
  if (String(e.self_id) !== record.self) return false
  if (record.ownerStable) {
    const clicker = callbackOwner(e)
    return clicker.stable && clicker.id === record.ownerId
  }
  return record.scope === contextKey(e)
}

/** 兼容旧调用：只返回 action 或 null。 */
export function resolveInstallerCallback(e) {
  return inspectInstallerCallback(e).action
}

function menu(button) {
  return [
    button('插件市场', { type: 'list', page: 1 }),
    button('已安装', { type: 'installed' }),
    button('使用帮助', { type: 'help' })
  ]
}

export function managerMenu(e) {
  const button = buttonFactory(e)
  return button ? [menu(button)] : []
}

/** 每页最多三排操作按钮、一排翻页和一排菜单。 */
function pageRows(button, items, page, total, action) {
  const rows = []
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2))
  const navigation = []
  if (page > 1) navigation.push(button('上一页', { ...action, page: page - 1 }))
  if (page < total) navigation.push(button('下一页', { ...action, page: page + 1 }))
  if (navigation.length) rows.push(navigation)
  rows.push(menu(button))
  return rows
}

export function listButtons(e, page, total) {
  const button = buttonFactory(e)
  return button ? pageRows(button, [], page, total, { type: 'list' }) : []
}

export function installedButtons(e, data, entries, protectedPlugins) {
  const button = buttonFactory(e)
  if (!button) return []
  const items = entries.slice(data.start - 1, data.end).flatMap((item, index) => {
    if (protectedPlugins.includes(item.pathname)) return []
    return [button(`卸载 ${data.plugins[index].number}`,
      { type: 'uninstall', name: item.pathname },
      { style: 1, uninstallName: item.pathname }
    )]
  })
  return pageRows(button, items, data.page, data.pages, { type: 'installed' })
}

export function searchButtons(e, data, result, keyword) {
  const button = buttonFactory(e)
  if (!button) return []
  const items = result.slice(data.start - 1, data.end).map((item, index) => button(
    `安装 ${String(data.start + index).padStart(2, '0')}`,
    { type: 'install', url: item.url },
    { style: 1, installName: item.pluginname || item.pathname }
  ))
  const action = keyword ? { type: 'search', keyword } : { type: 'list' }
  return pageRows(button, items, data.page, data.pages, action)
}

export async function replyWithInstallerButtons(e, message, rows = managerMenu(e)) {
  if (!rows.length || typeof globalThis.segment?.button !== 'function' || !isOfficialQQBot(e)) return e.reply(message)
  const segments = Array.isArray(message) ? [...message] : [message]
  segments.push(globalThis.segment.button(...rows))
  // 引用原事件，使用 QQBot 被动回复；回调事件由适配器处理 interaction event_id。
  return e.reply(segments, true)
}
