import path from 'node:path'
import { PluginRepositories } from '../Model/PluginRepositories.js'
const key = Symbol.for('JiuLi-Plugin.repositories-panel')
export function init(ctx) {
  // 原版锅巴不提供扩展页能力；不注册接口、不创建监听器。
  if (typeof ctx?.registerPage !== 'function' || typeof ctx?.registerApi !== 'function') return false
  globalThis[key]?.close()
  const repositories = new PluginRepositories(path.join(process.cwd(), 'plugins'), process.cwd())
  globalThis[key] = repositories
  ctx.registerPage({
    id: 'repositories',
    title: '插件仓库',
    icon: '🗂️',
    src: 'repositories.html',
    script: 'repositories.js',
    style: 'repositories.css',
    priority: 20
  })
  ctx.registerApi('get', '/repositories', async (req, res) => {
    try {
      res.json({ ok: true, result: await repositories.list({ force: req.query?.refresh === '1' }) })
    } catch {
      res.status(500).json({ ok: false, message: '无法读取插件仓库列表' })
    }
  })
  // 写入仍由锅巴统一鉴权，三种操作共用来源检查与错误提示。
  const operations = [
    ['auth', 'setAuth', 'enabled'],
    ['proxy', 'setProxy', 'enabled'],
    ['switch', 'switch', 'protocol']
  ]
  for (const [route, method, field] of operations) {
    ctx.registerApi('post', `/repositories/${route}`, async (req, res) => {
      if (req.headers?.['sec-fetch-site'] === 'cross-site')
        return res.status(403).json({ ok: false, message: '不允许跨站操作' })
      const body = req.body || {}
      try {
        const result = await repositories[method](body.name, body[field], body.version, body.kind)
        res.json({ ok: true, result })
      } catch (error) {
        const message = error.message.includes('Command failed')
          ? 'Git 配置操作失败，请检查目录权限'
          : error.message
        res.status(400).json({ ok: false, message })
      }
    })
  }
}
