import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { downloadImage } from "./ImageDownload.js"

const directory = fileURLToPath(new URL("../Resources/Code/bg/", import.meta.url))
const mimeTypes = new Map([[".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".png", "image/png"], [".webp", "image/webp"]])
let pending
let retryAt = 0

function dataUrl(mime, buffer) {
  return `data:${mime};base64,${buffer.toString("base64")}`
}

export async function localBackground() {
  try {
    const files = (await fs.readdir(directory)).filter(name => mimeTypes.has(path.extname(name).toLowerCase()))
    if (!files.length) return ""
    const name = files[Math.floor(Math.random() * files.length)]
    return dataUrl(mimeTypes.get(path.extname(name).toLowerCase()), await fs.readFile(path.join(directory, name)))
  } catch {
    return ""
  }
}

async function loadBackground() {
  if (Date.now() < retryAt) return localBackground()
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { mime, buffer } = await downloadImage("https://t.alcy.cc/mp", { timeout: 3000, requireImageType: true })
      return dataUrl(mime, buffer)
    } catch {
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500))
    }
  }
  // 连续失败时短暂使用本地图片，避免每张卡片都重复等超时。
  retryAt = Date.now() + 30000
  return localBackground()
}

export function getBgData() {
  pending ??= loadBackground().finally(() => { pending = undefined })
  return pending
}
