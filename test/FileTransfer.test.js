import assert from "node:assert/strict"
import test from "node:test"
import { once } from "node:events"
import { createServer } from "node:http"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { downloadPath, saveDownload, sendFile, withDownloadedFile } from "../Model/FileTransfer.js"
import FilePicker from "../Model/file.js"

test("下载成功才替换目标，HTTP 错误、连接中断和使用失败后均清理临时文件", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-transfer-"))
  const target = downloadPath(root, "文档 1.txt")
  const server = createServer((req, res) => {
    if (req.url === "/error") { res.writeHead(404); return res.end("not found") }
    if (req.url === "/cut") {
      res.writeHead(200, { "Content-Length": 4096 })
      res.write("partial")
      return setImmediate(() => res.destroy())
    }
    res.write("part 1")
    res.end("part 2")
  })
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await fs.rm(root, { recursive: true, force: true })
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const url = `http://127.0.0.1:${server.address().port}`
  await fs.writeFile(target, "previous", { mode: 0o600 })
  await assert.rejects(saveDownload(url + "/error", target), /404/)
  await assert.rejects(saveDownload(url + "/cut", target))
  await assert.rejects(withDownloadedFile(url, root, () => { throw new Error("read failure") }), /read failure/)
  assert.equal(await fs.readFile(target, "utf8"), "previous")
  assert.deepEqual(await fs.readdir(root), ["文档 1.txt"])
  await saveDownload(url, target)
  assert.equal(await fs.readFile(target, "utf8"), "part 1part 2")
  if (process.platform !== "win32") assert.equal((await fs.stat(target)).mode & 0o777, 0o600)
  assert.deepEqual(await fs.readdir(root), ["文档 1.txt"])
})

test("目标文件名只接受单个文件名，群聊、私聊与群文件系统使用对应接口", async () => {
  for (const name of ["", ".", "..", "a/b", "dir\\name", "C:file", null]) {
    assert.throws(() => downloadPath(".", name), /文件名无效/)
  }
  const group = { fs: { upload: file => "upload:" + file } }
  const friend = { sendFile: file => "send:" + file }
  assert.equal(await sendFile({ isGroup: true, group, friend }, "a"), "upload:a")
  assert.equal(await sendFile({ isGroup: false, group, friend }, "b"), "send:b")
  assert.throws(() => sendFile({ isGroup: true }, "c"), /不支持/)
})

test("文件选择限制并发检查数量，跳过消失的文件并保留选择序号", async t => {
  const original = globalThis.Bot
  t.after(() => { globalThis.Bot = original })
  let running = 0, peak = 0
  globalThis.Bot = {
    glob: async () => Array.from({ length: 40 }, (_, i) => String(i) + ".js"),
    async fsStat(file) {
      peak = Math.max(peak, ++running)
      await new Promise(resolve => setImmediate(resolve))
      running--
      if (file === "0.js") throw new Error("missing")
      return { isFile: () => file !== "2.js" }
    }
  }
  let response = { msg: " 2 " }
  const picker = new FilePicker({ reply() {}, awaitContext: async () => response })
  assert.equal(await picker.choose("*.js"), "3.js")
  assert.ok(peak > 1 && peak <= 16)
  response = { msg: "16.js" }
  assert.equal(await picker.choose("*.js"), "16.js")
  response = false
  assert.equal(await picker.choose("*.js"), false)
})

test("上传完成但没有分享链接时仍返回成功，失败后允许继续上传", async t => {
  const saved = { Bot: globalThis.Bot, plugin: globalThis.plugin, logger: globalThis.logger }
  t.after(() => Object.assign(globalThis, saved))
  globalThis.plugin = class { finish() {} }
  globalThis.logger = { warn() {}, error() {} }
  globalThis.Bot = { glob: async () => ["example"], fsStat: async () => ({ isFile: () => true }) }
  const { File } = await import("../Apps/File.js")
  const app = new File()
  app.reply = message => message
  const group = { sendFile: async () => false, getFileUrl: async () => { throw new Error("no link") } }
  app.e = { msg: "文件上传example", isMaster: true, isGroup: true, group }
  assert.match(await app.Upload(), /错误/)
  group.sendFile = async () => ({ fid: "id" })
  assert.equal(await app.Upload(), "文件上传完成")
  app.e.isMaster = false
  assert.equal(await app.Upload(), false)
})
