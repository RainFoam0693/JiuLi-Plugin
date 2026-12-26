import assert from "node:assert/strict"
import test from "node:test"
import { createServer } from "node:http"
import { once } from "node:events"
import { getBgData } from "../Model/Background.js"
import { getBaiduLatency } from "../Model/latency.js"
import { downloadImage, MAX_IMAGE_SIZE } from "../Model/ImageDownload.js"

test("图片下载计时覆盖响应正文，拒绝错误类型、空内容和超限响应", async t => {
  const server = createServer((req, res) => {
    res.setHeader("content-type", "Image/PNG; charset=binary")
    switch (req.url) {
      case "/slow": return res.write("partial")
      case "/large": res.setHeader("content-length", MAX_IMAGE_SIZE + 1); return res.flushHeaders()
      case "/empty": return res.end()
      case "/html": res.setHeader("content-type", "text/html"); break
      case "/binary": res.setHeader("content-type", "application/octet-stream"); break
      case "/error": res.statusCode = 503; break
    }
    res.write("ab")
    res.end("cd")
  })
  server.listen(0, "127.0.0.1")
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  await once(server, "listening")
  const url = `http://127.0.0.1:${server.address().port}`
  assert.deepEqual(await downloadImage(url), { mime: "image/png", buffer: Buffer.from("abcd") })
  assert.equal((await downloadImage(url + "/binary")).buffer.toString(), "abcd")
  await assert.rejects(downloadImage(url + "/binary", { requireImageType: true }), /不是图片/)
  await assert.rejects(downloadImage(url + "/slow", { timeout: 80 }), /超时/)
  await assert.rejects(downloadImage(url + "/large"), /15 MB/)
  await assert.rejects(downloadImage(url + "/html"), /不是图片/)
  await assert.rejects(downloadImage(url + "/empty"), /为空/)
  await assert.rejects(downloadImage(url + "/error"), /503/)
})

test("没有长度标头时也会在超过上限后立即停止读取", async t => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  let reads = 0
  const chunk = Buffer.alloc(1024 * 1024)
  async function* chunks() {
    while (reads < 30) {
      reads++
      yield chunk
    }
  }
  globalThis.fetch = async () => ({ ok: true, headers: new Headers(), body: chunks() })
  await assert.rejects(downloadImage("https://example.org"), /15 MB/)
  assert.equal(reads, 16)
})

test("同时渲染的卡片共享下载和测速，后续请求可刷新背景", async t => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  let backgrounds = 0
  let probes = 0
  globalThis.fetch = async (_, { method }) => {
    if (method === "HEAD") { probes++; return {} }
    return new Response(String(++backgrounds), { headers: { "content-type": "image/png" } })
  }
  const cards = await Promise.all(Array.from({ length: 10 }, () => Promise.all([getBgData(), getBaiduLatency()])))
  assert.equal(backgrounds, 1)
  assert.equal(probes, 1)
  assert.ok(cards.every(([bg]) => bg === "data:image/png;base64,MQ=="))
  assert.equal(await getBgData(), "data:image/png;base64,Mg==")
})
