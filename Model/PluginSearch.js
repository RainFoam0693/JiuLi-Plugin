export const PAGE_SIZE = 6
export const SEARCH_LIMIT = 30
const hosts = { 'github.com': 'GitHub', 'gitee.com': 'Gitee', 'gitcode.com': 'GitCode', 'gitcode.net': 'GitCode' }
const timestamp = () => new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })

function card(item, number, local) {
  const common = {
    number: String(number).padStart(2, '0'),
    name: item.pluginname || item.pathname,
    author: item.author || '未知作者',
    description: item.describe || '该插件暂无简介。'
  }
  if (local) return {
    ...common, host: 'LOCAL', repository: `plugins/${item.pathname}`, category: item.category || '本地插件',
    commandLabel: 'UNINSTALL COMMAND', command: `#卸载插件 ${item.pathname}`
  }
  const url = new URL(item.url)
  return {
    ...common, category: item.category || '插件', host: hosts[url.hostname] || url.hostname,
    repository: url.pathname.slice(1), command: `#安装插件 ${item.pathname}`
  }
}

function pageData(entries, page, { shown = entries.length, generatedAt = timestamp(), local = false, transform } = {}) {
  const pages = Math.ceil(shown / PAGE_SIZE)
  if (!Number.isSafeInteger(page) || page < 1 || page > pages) return null
  const offset = (page - 1) * PAGE_SIZE
  const end = Math.min(offset + PAGE_SIZE, shown)
  const plugins = entries.slice(offset, end).map((item, i) => card(transform ? transform(item) : item, offset + i + 1, local))
  return { generatedAt, total: entries.length, shown, page, pages, start: offset + 1, end, plugins }
}

export function buildSearchPages(result, keyword, generatedAt = timestamp()) {
  const shown = Math.min(result.length, SEARCH_LIMIT)
  return Array.from({ length: Math.ceil(shown / PAGE_SIZE) }, (_, i) => ({
    ...pageData(result, i + 1, { shown, generatedAt }), keyword
  }))
}

export function buildMarketPage(entries, page, transform) {
  const data = pageData(entries, page, { transform })
  return data && {
    ...data, keyword: '全部插件 · 功能 / 游戏 IP / 文游', heading: '插件市场', viewLabel: '插件索引',
    counterLabel: '收录插件 · PLUGINS', hint: '发送 #插件列表页码 翻页，例如 #插件列表2。'
  }
}

export function buildInstalledPage(entries, page) {
  const data = pageData(entries, page, { local: true })
  return data && {
    ...data, heading: '已安装插件', keyword: '本地插件 · 安装目录一览', viewLabel: '本地插件',
    counterLabel: '已安装 · INSTALLED', hint: '发送 #已安装插件2 查看下一页。',
    notice: '下方为本地目录对应的卸载指令，请确认插件后再执行。'
  }
}

export function parseRepositorySearch(message) {
  const match = /^#(?:搜索(github|gitcode)?仓库|(github|gitcode)搜索)(.+)$/i.exec(message)
  if (!match) return null
  const platform = (match[1] || match[2] || '').toLowerCase()
  return { platform: platform ? hosts[platform + '.com'] : '所有平台', keyword: match[3].trim() }
}

export function searchRepositories(entries, { platform, keyword }) {
  const query = keyword.toLowerCase()
  const results = []
  for (const entry of entries) {
    if (![entry.pluginname, entry.pathname, entry.author, entry.describe, ...(entry.aliases || [])]
      .some(value => value?.toLowerCase().includes(query))) continue
    const host = hosts[new URL(entry.url).hostname]
    if (!host || (platform !== '所有平台' && host !== platform)) continue
    results.push({ ...entry, platform: host })
    if (results.length === 15) break
  }
  return results
}
