import { createReadStream } from "node:fs"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createInterface } from "node:readline"
import { withDownloadedFile } from "./FileTransfer.js"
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

export async function readDocument(plugin, target, range) {
  if (/^https?:\/\//i.test(target)) {
    const suffix = path.extname(new URL(target).pathname).slice(1)
    const text = await withDownloadedFile(target, os.tmpdir(), file => readText(file, range))
    return { text, suffix }
  }
  const file = target && await new File(plugin).choose(target)
  if (!file) throw new Error("文件不存在")
  return { text: await readText(file, range), suffix: path.extname(file).slice(1) }
}
