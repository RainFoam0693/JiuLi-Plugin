import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { parseLogCommand, readLogLines, selectLogLines } from "../Model/ImageLog.js"
import { highlightLogLine } from "../Model/LogHighlight.js"

test("日志指令保留默认值，行数限制为 1 到 1000", () => {
  assert.deepEqual(parseLogCommand("#图片日志"), { isError: false, limit: 100, keyword: "" })
  assert.deepEqual(parseLogCommand("#错误图片日志 1234 超时 "), { isError: true, limit: 1000, keyword: "超时" })
  assert.equal(parseLogCommand("#运行图片日志0").limit, 1)
  assert.equal(parseLogCommand("#日志"), null)
})

test("倒序按块读取与全量筛选一致，保留跨块 UTF-8、ANSI 和超长行", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-log-"))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, "command.log")
  await assert.rejects(readLogLines(file, { limit: 1 }), { code: "ENOENT" })
  const size = 64 * 1024
  for (const raw of [
    "", "单行", "\n\r\n第一行\n\n最后一行\n",
    "前\n\x1b[31m错误\x1b[0m\r\n末尾",
    "错误\n" + "中".repeat(size) + "\n错误" + "x".repeat(size - 2),
    "错误\n" + "x".repeat(size - 1) + "\n".repeat(size) + "尾",
    "错误\n正常\n".repeat(16000)
  ]) {
    await fs.writeFile(file, raw)
    for (const options of [{ limit: 100 }, { limit: 1 }, { limit: 3, keyword: "错误" }, { limit: 5, keyword: "无记录" }]) {
      assert.deepEqual(await readLogLines(file, options), selectLogLines(raw, options))
    }
  }
})

test("日志高亮识别级别、时间并转义原始文本", () => {
  const html = highlightLogLine('[19:20:35.001] [WARN] <b>42</b> "消息"')
  assert.match(html, /hljs-keyword">WARN/)
  assert.match(html, /hljs-meta">19:20:35.001/)
  assert.match(html, /&lt;b&gt;/)
})
