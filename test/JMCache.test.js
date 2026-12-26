import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { JMCache } from "../Model/JMCache.js"
import { sendJmResults } from "../Model/JM.js"

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-cache-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  return { cache: new JMCache(root), root, index: path.join(root, "本子信息.json") }
}

test("同一 ID 只处理一次，多个任务并发保存不会丢失记录或删除发送中的文件", async t => {
  const { cache, root, index } = await fixture(t)
  assert.equal(cache.begin("1"), true)
  assert.equal(cache.begin("1"), false)
  for (const name of ["1.pdf", "2.pdf", "3.pdf", "readme.pdf"]) {
    const file = path.join(root, name)
    await fs.writeFile(file, "test")
    await fs.utimes(file, 1, Number(name[0]) || 1)
  }
  await Promise.all(Array.from({ length: 8 }, (_, id) => cache.save(String(id), { id }, 2)))
  const records = JSON.parse(await fs.readFile(index, "utf8"))
  assert.equal(Object.keys(records).length, 8)
  assert.equal(records["7"].id, 7)
  assert.deepEqual((await fs.readdir(root)).sort(), ["1.pdf", "3.pdf", "readme.pdf", "本子信息.json"])
  cache.finish("1")
  await cache.cleanup(1)
  await assert.rejects(fs.stat(path.join(root, "1.pdf")), { code: "ENOENT" })
  assert.equal(cache.begin("1"), true)
})

test("损坏的索引保留原样，修复后队列还能继续写入", async t => {
  const { cache, index } = await fixture(t)
  await fs.writeFile(index, "invalid")
  await assert.rejects(cache.save("1", {}, 1))
  assert.equal(await fs.readFile(index, "utf8"), "invalid")
  await fs.writeFile(index, "{}")
  await cache.save("2", { id: "2" }, 1)
  assert.deepEqual(JSON.parse(await fs.readFile(index, "utf8")), { 2: { id: "2" } })
})

test("排行榜和搜索结果每十条打包，缺少转发能力时使用普通消息", async () => {
  const e = { user_id: 1, isGroup: true, group: { makeForwardMsg: rows => rows }, reply: result => result }
  const rows = await sendJmResults(e, Array.from({ length: 21 }, (_, i) => String(i)), "标题", "作者")
  assert.equal(rows.length, 3)
  assert.equal(rows.at(-1).message, "20")
  assert.equal(rows[0].nickname, "作者")
  assert.equal(await sendJmResults({ reply: e.reply }, ["1", "2"], "标题"), "标题\n\n1\n2")
})
