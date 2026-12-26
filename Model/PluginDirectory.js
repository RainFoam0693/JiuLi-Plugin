import fs from 'node:fs/promises'
import path from 'node:path'

const active = new Set()

// 消息各自创建插件实例，同一进程内的安装、卸载和分支切换必须共享状态。
export function beginPluginChange(directory) {
  const absolute = path.resolve(directory)
  const key = process.platform === 'linux' ? absolute : absolute.toLowerCase()
  if (active.has(key)) throw new Error(`插件 [${path.basename(directory)}] 正在操作中，请稍后重试`)
  active.add(key)
  return () => active.delete(key)
}

async function requireMissing(directory) {
  try {
    await fs.lstat(directory)
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  throw new Error(`[${path.basename(directory)}] 已存在`)
}

/** 下载和设置远端都在独立目录完成，只清理本次创建的临时文件。 */
export async function stagePlugin(directory, prepare) {
  await requireMissing(directory)
  const parent = path.dirname(directory)
  await fs.mkdir(parent, { recursive: true })
  const temporary = await fs.mkdtemp(path.join(parent, '.jiuli-install-'))
  const staged = path.join(temporary, 'plugin')
  try {
    await prepare(staged)
    // 下载期间可能有其他程序创建目标目录。
    await requireMissing(directory)
    await fs.rename(staged, directory)
  } finally {
    await fs.rm(temporary, { recursive: true, force: true })
  }
}
