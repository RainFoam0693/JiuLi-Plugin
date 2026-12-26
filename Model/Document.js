import { createReadStream } from "node:fs"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createInterface } from "node:readline"
import File from "./file.js"

export function parseSourceCommand(message) {
  const [, first, last, target] = /^sc(?:(\d+)~(\d+))?([\s\S]*)$/.exec(message)
  const start = Number(first ?? 1)
  const end = last === undefined ? undefined : Number(last)
  if (!Number.isSafeInteger(start) || start < 1 || (end !== undefined && (!Number.isSafeInteger(end) || end < start))) {
    throw new RangeError("请使用有效行号，例如 sc10~20 文件路径")
  }
  return { target: target.trim(), start, end }
}

async function readText(file, range) {
  if (range?.end === undefined) return fs.readFile(file, "utf8")
  const stream = createReadStream(file, { encoding: "utf8" })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  const selected = []
  try {
    let number = 0
    for await (const line of lines) {
      number++
      if (number >= range.start) selected.push(line)
      if (number === range.end) break
    }
    if (!selected.length) throw new RangeError("起始行号超过文件总行数")
    return selected.join("\n")
  } finally {
    lines.close()
    stream.destroy()
  }
}

/** 保留宿主的下载和通配符选择能力。远程文件按请求隔离，读取后立即清理。 */
export async function readDocument(plugin, target, range) {
  let temporary
  try {
    let file, name
    if (/^https?:\/\//i.test(target)) {
      name = new URL(target).pathname
      temporary = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-preview-"))
      file = path.join(temporary, "document")
      if (!await Bot.download(target, file)) throw new Error("文件下载错误")
    } else {
      file = target && await new File(plugin).choose(target)
      if (!file) throw new Error("文件不存在")
      name = file
    }
    return { text: await readText(file, range), suffix: path.extname(name).slice(1) }
  } finally {
    if (temporary) await fs.rm(temporary, { recursive: true, force: true })
  }
}
