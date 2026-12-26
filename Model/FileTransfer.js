import fs from "node:fs/promises"
import { createWriteStream } from "node:fs"
import path from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"

async function download(url, file) {
  if (!/^https?:\/\//i.test(url)) {
    if (await Bot.download(url, file) === false) throw new Error("文件下载失败")
    return
  }

  // 仅限制等待数据的时间，大文件正常传输时可持续超过 30 秒。
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30000)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`文件下载失败（HTTP ${response.status}）`)
    if (!response.body) throw new Error("下载响应没有文件内容")
    const stream = Readable.from(response.body, { objectMode: false })
    stream.on("data", () => timer.refresh())
    await pipeline(stream, createWriteStream(file))
  } catch (error) {
    if (controller.signal.aborted) throw new Error("文件下载超时")
    controller.abort()
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/** 下载、使用、清理在同一个作用域完成，失败不会覆盖原文件。 */
export async function withDownloadedFile(url, directory, useFile) {
  const temp = await fs.mkdtemp(path.join(directory, ".jiuli-download-"))
  try {
    const file = path.join(temp, "content")
    await download(url, file)
    return await useFile(file)
  } finally {
    await fs.rm(temp, { recursive: true, force: true })
  }
}

export function downloadPath(directory, name) {
  if (!name || name === "." || name === ".." || /[\\/\0]/.test(name) || path.win32.basename(name) !== name) {
    throw new Error("文件名无效")
  }
  return path.resolve(directory || process.cwd(), name)
}

export async function saveDownload(url, target) {
  const directory = path.dirname(target)
  await fs.mkdir(directory, { recursive: true })
  await withDownloadedFile(url, directory, async file => {
    const original = await fs.lstat(target).catch(error => {
      if (error.code !== "ENOENT") throw error
    })
    if (original) {
      if (!original.isFile()) throw new Error("目标路径不是普通文件")
      await fs.chmod(file, original.mode & 0o777)
    }
    await fs.rename(file, target)
  })
}

export function sendFile(event, file) {
  const target = event.isGroup ? event.group : event.friend
  if (typeof target?.sendFile === "function") return target.sendFile(file)
  if (event.isGroup && typeof target?.fs?.upload === "function") return target.fs.upload(file)
  throw new Error(event.isGroup ? "当前群适配器不支持发送文件" : "当前私聊适配器不支持发送文件")
}
