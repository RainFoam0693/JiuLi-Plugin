export const MAX_IMAGE_SIZE = 15 * 1024 * 1024

function checkLength(length) {
  if (length > MAX_IMAGE_SIZE) throw new Error("图片不能超过 15 MB")
}

export function checkImageSize(buffer) {
  checkLength(buffer.length)
  if (!buffer.length) throw new Error("图片内容为空")
  return buffer
}

// 分块计数，兼容没有 Content-Length、分块传输或经过解压的响应。
async function readImage(response) {
  checkLength(Number(response.headers.get("content-length")))
  if (!response.body?.[Symbol.asyncIterator]) {
    return checkImageSize(Buffer.from(await response.arrayBuffer()))
  }
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    checkLength(length)
    chunks.push(chunk)
  }
  return checkImageSize(Buffer.concat(chunks, length))
}

export async function downloadImage(url, { timeout = 10000, requireImageType = false } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: "follow" })
    if (!response.ok) throw new Error(`图片下载失败（HTTP ${response.status}）`)
    const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || ""
    const binary = !mime || mime === "application/octet-stream" || mime === "binary/octet-stream"
    if (!/^image\/[\w.+-]+$/.test(mime) && (requireImageType || !binary)) {
      throw new Error("链接返回的内容不是图片")
    }
    return { mime, buffer: await readImage(response) }
  } catch (error) {
    if (controller.signal.aborted || error.name === "AbortError") throw new Error("图片下载超时")
    controller.abort()
    throw error
  } finally {
    clearTimeout(timer)
  }
}
