import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs/promises"
import { readDocument, parseSourceCommand } from "../Model/Document.js"
import { renderSource, renderMarkdown } from "../Model/DocumentHighlight.js"
import { cardTemplate } from "../Model/CardData.js"

test("源码行号只匹配指令开头，拒绝反向或无效区间", () => {
  assert.deepEqual(parseSourceCommand("sc2~4 a.js"), { target: "a.js", start: 2, end: 4 })
  assert.deepEqual(parseSourceCommand("sc src/sc1~2.js"), { target: "src/sc1~2.js", start: 1, end: undefined })
  for (const input of ["sc0~3 a", "sc8~5 a", "sc1~9007199254740993 a"]) {
    assert.throws(() => parseSourceCommand(input), /有效行号/)
  }
})

test("并发预览各自读取文件，URL 保留扩展名，成功和异常均清理临时目录", async t => {
  const paths = new Set()
  const original = globalThis.Bot
  t.after(() => { globalThis.Bot = original })
  globalThis.Bot = {
    async download(url, file) {
      paths.add(file)
      await fs.writeFile(file, "第一行\r\n" + url + "\n结尾")
      return !url.endsWith("failed")
    }
  }
  const urls = ["https://example.org/1.js?q=.txt", "https://example.org/2.py"]
  const items = await Promise.all(urls.map(url => readDocument({}, url, { start: 2, end: 3 })))
  assert.deepEqual(items, [{ text: urls[0] + "\n结尾", suffix: "js" }, { text: urls[1] + "\n结尾", suffix: "py" }])
  await assert.rejects(readDocument({}, urls[0], { start: 5, end: 7 }), /总行数/)
  await assert.rejects(readDocument({}, "https://example.org/failed"), /下载错误/)
  assert.equal(paths.size, 4)
  for (const file of paths) await assert.rejects(fs.stat(file), { code: "ENOENT" })
})

test("本地高亮保留跨行注释、行号、缩进和文本转义", () => {
  const html = renderSource("/*第一\r\n第二*/\n  const a = '<b>'", "js", 20)
  assert.match(html, /hljs-comment[^]*第一[^]*第二\*\/<\/span>/)
  assert.match(html, /line-number">22<\/span>  <span class="hljs-keyword">const/)
  assert.match(html, /&lt;b&gt;/)
  assert.match(renderSource("<i>&", "unknown", 1), /&lt;i&gt;&amp;/)
  assert.match(renderMarkdown("~~~js\nconst test = 1\n~~~"), /hljs-keyword/)
  for (const name of ["Markdown", "SourceCode", "Code"]) assert.match(cardTemplate(name).highlightCss, /hljs/)
})
