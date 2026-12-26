import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

/** 不同 ID 可以同时处理，只有共享索引和清理操作需要排队。 */
export class JMCache {
  constructor(directory) {
    this.directory = directory
    this.active = new Set()
    this.pending = Promise.resolve()
  }

  begin(id) {
    if (this.active.has(id)) return false
    this.active.add(id)
    return true
  }

  finish(id) {
    this.active.delete(id)
  }

  save(id, info, limit) {
    const task = this.pending.then(async () => {
      await this.saveInfo(id, info)
      await this.cleanup(limit)
    })
    this.pending = task.catch(() => {})
    return task
  }

  async saveInfo(id, info) {
    const file = path.join(this.directory, '本子信息.json')
    let records = {}
    try {
      records = JSON.parse(await fs.readFile(file, 'utf8'))
      if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('缓存索引格式错误')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    records[id] = info
    const temporary = `${file}.${randomUUID()}.tmp`
    try {
      await fs.writeFile(temporary, JSON.stringify(records, null, 2), { flag: 'wx' })
      await fs.rename(temporary, file)
    } finally {
      await fs.rm(temporary, { force: true })
    }
  }

  async cleanup(limit) {
    const files = (await fs.readdir(this.directory, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /^\d+\.pdf$/i.test(entry.name))
    if (files.length <= limit) return
    const candidates = []
    for (const entry of files) {
      const id = path.parse(entry.name).name
      if (this.active.has(id)) continue
      const file = path.join(this.directory, entry.name)
      try {
        candidates.push({ file, id, time: (await fs.stat(file)).mtimeMs })
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    candidates.sort((a, b) => a.time - b.time)
    let excess = files.length - limit
    for (const { id, file } of candidates) {
      if (!excess) break
      if (this.active.has(id)) continue
      await fs.rm(file, { force: true })
      excess--
    }
  }
}
