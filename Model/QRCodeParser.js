import { checkImageSize, downloadImage, MAX_IMAGE_SIZE } from "./ImageDownload.js"
import fs from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader"

const require = createRequire(import.meta.url)
const wasmPath = require.resolve("zxing-wasm/reader/zxing_reader.wasm")
prepareZXingModule({
  overrides: {
    wasmBinary: await fs.readFile(wasmPath)
  }
})

const MAX_INPUT_PIXELS = 50 * 1024 * 1024
const NORMALIZED_MAX_EDGE = 2400
const QUIET_ZONE = 32
const DETAIL_TARGET_EDGE = 1000
const MAX_DETAIL_SOURCE_EDGE = 1400
let zbarModulePromise
let wechatModulePromise

const READER_OPTIONS = {
  formats: ["QRCode"],
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDenoise: true,
  maxNumberOfSymbols: 32
}

const whiteBorder = {
  top: QUIET_ZONE, bottom: QUIET_ZONE, left: QUIET_ZONE, right: QUIET_ZONE, background: "#ffffff"
}

// 两个备用引擎共享同一张 RGBA 像素图。
async function pixels(image) {
  const { data, info } = await image.toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return {
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    width: info.width, height: info.height
  }
}

function fromPixels({ data, width, height }) {
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } })
}

function prepareImage(buffer) {
  return pixels(sharp(buffer, { failOn: "none", limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize({ width: NORMALIZED_MAX_EDGE, height: NORMALIZED_MAX_EDGE, fit: "inside", withoutEnlargement: true }))
}

export default class QRCodeParser {
  async parse (input) {
    try {
      const buffer = await this.toBuffer(input)
      let hasDamagedQRCode = false
      const markDamaged = () => { hasDamagedQRCode = true }
      let results = await this.decodeCandidates([{ name: "original", buffer }], markDamaged)

      if (!results.length) {
        const image = await prepareImage(buffer)
        results = await this.decodeWithZBar(image)
        if (!results.length) results = await this.decodeWithWechat(image)
        if (!results.length) {
          for await (const candidates of this.buildFallbackStages(image)) {
            results = await this.decodeCandidates(candidates, markDamaged)
            if (results.length) break
          }
        }
      }

      if (!results.length && hasDamagedQRCode)
      { return { code: 1, msg: "检测到二维码结构，但数据校验失败；图片可能经过多次截图压缩、被遮挡或过度美化，请发送最初的清晰原图", data: null, Result: [] } }

      if (!results.length)
      { return { code: 1, msg: "未识别到有效二维码，请发送清晰原图或先裁剪二维码区域；过度美化的二维码可能不含可恢复数据", data: null, Result: [] } }

      const normalized = this.normalizeResults(results)

      if (!normalized.length)
      { return { code: 1, msg: "未检测到二维码", data: null, Result: [] } }

      logger.mark(`[二维码解析] 识别到 ${normalized.length} 个二维码`)
      return {
        code: 0,
        msg: "识别成功",
        data: normalized[0].text,
        Result: normalized
      }
    } catch (error) {
      logger.warn(`[二维码解析] ${error.stack || error.message}`)
      return {
        code: 2,
        msg: `二维码解析失败：${error.message || "未知错误"}`,
        data: null,
        Result: []
      }
    }
  }

  async decodeCandidates (candidates, onDamaged = () => {}) {
    const results = []

    for (const candidate of candidates) {
      try {
        const decoded = await readBarcodes(candidate.buffer ?? await candidate.render(), {
          ...READER_OPTIONS,
          tryDownscale: candidate.name === "original",
          returnErrors: true
        })
        if (decoded.some(item => item.format === "QRCode" && item.error))
        { onDamaged() }
        results.push(...decoded)
      } catch (error) {
        logger.debug?.(`[二维码解析] 候选 ${candidate.name} 解码失败：${error.message}`)
      }
    }

    return this.normalizeResults(results)
  }

  normalizeResults (results) {
    const seen = new Set()
    return results.filter(item => {
      if (item.error || typeof item.text !== "string" || !item.text || seen.has(item.text))
      { return false }

      seen.add(item.text)
      return true
    })
  }

  async decodeWithZBar (image) {
    try {
      zbarModulePromise ||= import("@undecaf/zbar-wasm")
      const { scanImageData } = await zbarModulePromise
      const symbols = await scanImageData(image)

      return this.normalizeResults(symbols
        .filter(symbol => symbol.typeName === "ZBAR_QRCODE")
        .map(symbol => ({
          format: "QRCode",
          text: symbol.decode(),
          position: symbol.points,
          symbologyIdentifier: "ZBar"
        })))
    } catch (error) {
      logger.debug?.(`[二维码解析] ZBar fallback 解码失败：${error.message}`)
      return []
    }
  }

  async decodeWithWechat (image) {
    try {
      wechatModulePromise ||= import("qr-scanner-wechat")
      const { ready, scan } = await wechatModulePromise
      await ready()
      const result = await scan(image)
      if (!result?.text)
      { return [] }

      const { rect } = result
      const position = rect
        ? [
            { x: rect.x, y: rect.y },
            { x: rect.x + rect.width, y: rect.y },
            { x: rect.x + rect.width, y: rect.y + rect.height },
            { x: rect.x, y: rect.y + rect.height }
          ]
        : undefined

      return [{
        format: "QRCode",
        text: result.text,
        position,
        symbologyIdentifier: "WeChatQRCode"
      }]
    } catch (error) {
      logger.debug?.(`[二维码解析] WeChatQRCode fallback 解码失败：${error.message}`)
      return []
    }
  }

  async * buildFallbackStages (image) {
    const { width, height } = image
    const normalized = await fromPixels(image).flatten({ background: "#ffffff" }).greyscale().raw().toBuffer()
    // 灰度完全一致的图片无法通过锐化、裁切或阈值化恢复二维码。
    if (normalized.every(value => value === normalized[0])) return

    const gray = data => sharp(data, { raw: { width, height, channels: 1 } })
      .pipelineColourspace("b-w").toColourspace("b-w")
    const png = image => image.png({ compressionLevel: 1 }).toBuffer()
    const enhanced = await gray(normalized).normalize().sharpen().raw().toBuffer()

    yield [
      { name: "normalized", render: () => png(gray(normalized)) },
      { name: "enhanced", render: () => png(gray(enhanced)) }
    ]

    // 延迟到解码时才构造切片，一次只保留当前候选图。
    const regions = this.createScanRegions(width, height)
    if (regions.length) {
      yield regions.map((region, index) => ({
        name: `region-${index + 1}`,
        render: () => png(gray(enhanced).extract(region).extend(whiteBorder))
      }))
    }

    const details = this.createDetailRegions(width, height)
    for (let offset = 0; offset < details.length; offset += 3) {
      yield details.slice(offset, offset + 3).map((region, index) => ({
        name: `detail-${offset + index + 1}`,
        render: () => png(gray(normalized).extract(region)
          .resize({ width: DETAIL_TARGET_EDGE, height: DETAIL_TARGET_EDGE, fit: "fill", kernel: "lanczos3" })
          .normalize()
          .sharpen()
          .extend(whiteBorder))
      }))
    }

    yield [96, 128, 160, 192].map(value => ({
      name: `threshold-${value}`,
      render: () => png(gray(enhanced).threshold(value))
    }))
  }

  createScanRegions (width, height) {
    if (Math.max(width, height) < 1000)
    { return [] }

    const regions = []
    if (height / width >= 1.5) {
      const regionHeight = Math.min(height, Math.ceil(width * 1.35))
      const positions = [0, Math.round((height - regionHeight) / 2), height - regionHeight]
      for (const top of positions)
      { regions.push({ left: 0, top, width, height: regionHeight }) }
    } else if (width / height >= 1.5) {
      const regionWidth = Math.min(width, Math.ceil(height * 1.35))
      const positions = [0, Math.round((width - regionWidth) / 2), width - regionWidth]
      for (const left of positions)
      { regions.push({ left, top: 0, width: regionWidth, height }) }
    } else {
      const regionWidth = Math.ceil(width * 0.7)
      const regionHeight = Math.ceil(height * 0.7)
      const left = width - regionWidth
      const top = height - regionHeight
      regions.push(
        { left: 0, top: 0, width: regionWidth, height: regionHeight },
        { left, top: 0, width: regionWidth, height: regionHeight },
        { left: 0, top, width: regionWidth, height: regionHeight },
        { left, top, width: regionWidth, height: regionHeight }
      )
    }

    return regions.filter((region, index) =>
      regions.findIndex(item => JSON.stringify(item) === JSON.stringify(region)) === index)
  }

  createDetailRegions (width, height) {
    const minEdge = Math.min(width, height)
    if (minEdge < 480 || minEdge > MAX_DETAIL_SOURCE_EDGE)
    { return [] }

    const size = Math.floor(minEdge * 0.62)
    const xPositions = this.createWindowPositions(width, size, 3)
    const yCount = Math.min(6, Math.max(3, Math.ceil(height / (size * 0.55))))
    const yPositions = this.createWindowPositions(height, size, yCount)
    const regions = []

    for (const top of yPositions) {
      for (const left of xPositions)
      { regions.push({ left, top, width: size, height: size }) }
    }

    return regions
  }

  createWindowPositions (edge, windowSize, count) {
    const remaining = edge - windowSize
    if (remaining <= 0)
    { return [0] }

    return [...new Set(Array.from({ length: count }, (_, index) =>
      Math.round(remaining * index / Math.max(1, count - 1))))]
  }

  async toBuffer (input) {
    if (Buffer.isBuffer(input))
    { return this.checkSize(input) }

    if (typeof input !== "string" || !input.trim())
    { throw new Error("未提供二维码图片") }

    if (input.startsWith("base64://"))
    { return this.checkSize(Buffer.from(input.slice(9), "base64")) }

    if (input.startsWith("data:")) {
      const match = input.match(/^data:image\/[^;]+;base64,(.+)$/s)
      if (!match) throw new Error("图片 Base64 格式无效")
      return this.checkSize(Buffer.from(match[1], "base64"))
    }

    if (/^https?:\/\//i.test(input))
    { return this.download(input) }

    const filePath = input.startsWith("file://") ? fileURLToPath(input) : path.resolve(input)
    const file = await fs.open(filePath, "r")
    try {
      if ((await file.stat()).size > MAX_IMAGE_SIZE) throw new Error("图片不能超过 15 MB")
      return this.checkSize(await file.readFile())
    } finally {
      await file.close()
    }
  }

  async download (url) {
    return (await downloadImage(url)).buffer
  }

  checkSize (buffer) {
    return checkImageSize(buffer)
  }
}
