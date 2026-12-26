import fs from 'node:fs/promises'
import path from 'node:path'
import { PAGE_SIZE, buildInstalledPage } from './PluginSearch.js'

const reserved = new Set(['config', 'logs', 'data', 'temp', 'node_modules'])

export function isProtectedDirectory(name, protectedPlugins = []) {
  const key = name.toLowerCase()
  return key.startsWith('.') || reserved.has(key) || protectedPlugins.some(item => String(item).toLowerCase() === key)
}

async function readMetadata(root, name) {
  try {
    return JSON.parse(await fs.readFile(path.join(root, name, 'package.json'), 'utf8')) || {}
  } catch {
    return {}
  }
}

async function optionalIndex(fetchIndex) {
  // 本地列表最多等 1.5 秒。超时后索引仍可在后台完成刷新，供后续查询复用。
  let timer
  try {
    return await Promise.race([
      fetchIndex(),
      new Promise(resolve => { timer = setTimeout(() => resolve([]), 1500) })
    ])
  } catch (error) {
    globalThis.logger?.warn?.(`[插件管理器] 改用本地插件信息：${error.message}`)
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function loadInstalledPage({ pluginsDir, protectedPlugins }, page, fetchIndex) {
  const files = await fs.readdir(pluginsDir, { withFileTypes: true })
  const entries = files
    .filter(file => file.isDirectory() && !isProtectedDirectory(file.name, protectedPlugins))
    .map(file => ({ pathname: file.name }))
    .sort((a, b) => a.pathname.localeCompare(b.pathname))
  const total = Math.ceil(entries.length / PAGE_SIZE)
  if (!Number.isSafeInteger(page) || page < 1 || page > total) return { entries, total, data: null }

  const start = (page - 1) * PAGE_SIZE
  const visible = entries.slice(start, start + PAGE_SIZE)
  const [index, metadata] = await Promise.all([
    optionalIndex(fetchIndex),
    Promise.all(visible.map(entry => readMetadata(pluginsDir, entry.pathname)))
  ])
  const lookup = new Map()
  for (const item of index) {
    for (const name of [item.pathname, ...(item.aliases || [])]) {
      const key = name.toLowerCase()
      if (!lookup.has(key)) lookup.set(key, item)
    }
  }
  visible.forEach((entry, i) => {
    const remote = lookup.get(entry.pathname.toLowerCase())
    const local = metadata[i]
    const author = typeof local.author === 'string' ? local.author : local.author?.name
    Object.assign(entry, {
      pluginname: remote?.pluginname || local.name || entry.pathname,
      author: remote?.author || author || '未知作者',
      describe: remote?.describe || local.description || '本地插件，暂无简介。',
      category: remote?.category || '本地插件'
    })
  })
  return { entries, total, data: buildInstalledPage(entries, page) }
}
