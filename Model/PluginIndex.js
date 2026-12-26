import { fetchPluginSources, PLUGIN_SOURCES } from './PluginApi.js'

const CACHE_TTL = 10 * 60 * 1000
const RETRY_TTL = 60 * 1000
const DESCRIPTION_LIMIT = 140
let cache = null
let pending = null
let generation = 0

export function repositoryUrl(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || !['github.com', 'gitee.com', 'gitcode.com', 'gitcode.net'].includes(url.hostname)) throw new Error('请提供 GitHub / Gitee / GitCode 的 HTTPS 仓库地址')
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length !== 2) throw new Error('请提供仓库首页地址')
  const name = decodeURIComponent(parts[1]).replace(/\.git$/, '')
  if (!/^[\w.-]+$/.test(name) || name === '.' || name === '..') throw new Error('仓库名称格式不正确')
  return { url: `https://${url.hostname}/${parts[0]}/${name}`, pathname: name }
}

function firstRepository(...values) {
  for (const value of values) {
    if (!value) continue
    try { return repositoryUrl(value) } catch { /* 继续尝试网页或克隆地址 */ }
  }
  return null
}

/** 接口条目统一成安装与卡片使用的字段。 */
function parseApiEntries(records) {
  const entries = []
  for (const { item, source } of records) {
    try {
      const repo = firstRepository(item.url, item.html_url, item.clone_url)
      if (!repo) continue
      const pluginname = String(item.name || item.pluginname || item.repo || repo.pathname).trim()
      const author = item.owner || item.author
      const owner = String(typeof author === 'string' ? author : author?.login || author?.name || '').trim()
      const aliases = [...pluginname.matchAll(/[（(]([\w.@-]+)[）)]/g)].map(match => match[1])
      if (item.repo) aliases.push(String(item.repo))
      aliases.push(new URL(repo.url).pathname.slice(1))
      if (owner && item.repo) aliases.push(`${owner}/${item.repo}`)
      const describe = String(item.description || item.describe || '').trim()
      const clone = firstRepository(item.clone_url)?.url
      entries.push({
        ...repo,
        pluginname,
        aliases: [...new Set(aliases)],
        author: owner,
        // 接口简介通常很长，截断后保持原版卡片的高度。
        describe: describe.length > DESCRIPTION_LIMIT ? `${describe.slice(0, DESCRIPTION_LIMIT)}…` : describe,
        category: item.category?.name || String(item.category || source),
        clone_url: clone ? `${clone}.git` : '',
        mirrors: (Array.isArray(item.mirrors) ? item.mirrors : []).map(url => firstRepository(url)?.url).filter(Boolean)
      })
    } catch { /* 地址不规范的条目跳过 */ }
  }
  return entries
}

async function refreshIndex(fetcher, version, previous) {
  try {
    const records = await fetchPluginSources(fetcher)
    const groups = new Map()
    let complete = true
    for (const { name } of PLUGIN_SOURCES) {
      const entries = parseApiEntries(records.filter(record => record.source === name))
      if (!entries.length) complete = false
      groups.set(name, entries.length ? entries : previous?.groups.get(name) || [])
    }
    const all = [...groups.values()].flat()
    if (!all.length) throw new Error('接口没有可安装的插件')
    const entries = [...new Map(all.map(entry => [entry.url.toLowerCase(), entry])).values()]
    const expires = Date.now() + (complete ? CACHE_TTL : RETRY_TTL)
    if (version === generation) cache = { groups, entries, expires }
    return entries
  } catch (error) {
    if (!previous) throw new Error(`读取插件索引失败：${error.message}`)
    if (version === generation) cache = { ...previous, expires: Date.now() + RETRY_TTL }
    globalThis.logger?.warn?.(`[插件管理器] 插件接口不可用，使用上次缓存：${error.message}`)
    return previous.entries
  }
}

/** 并发调用只刷新一次。缺失分类沿用旧数据并在一分钟后重试。 */
export async function fetchPluginIndex(fetcher = globalThis.fetch) {
  if (cache && Date.now() < cache.expires) return cache.entries
  if (pending) return pending
  const version = generation
  pending = refreshIndex(fetcher, version, cache)
  try {
    return await pending
  } finally {
    if (version === generation) pending = null
  }
}

/** 清空后早先发出的请求仍可返回给调用者，但不能覆盖新的缓存。 */
export function clearPluginIndexCache() {
  generation++
  cache = null
  pending = null
}
