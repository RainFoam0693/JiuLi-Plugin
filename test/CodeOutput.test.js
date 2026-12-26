import assert from "node:assert/strict"
import test from "node:test"
import { ansiHtml, renderCodeOutput } from "../Model/CodeOutput.js"
import { highlightCommand } from "../Model/ShellHighlight.js"

test("每条命令使用独立颜色状态，HTML 特殊字符正确转义", () => {
  assert.match(ansiHtml("\x1b[31mred"), /color:/)
  assert.equal(ansiHtml("plain"), "plain")
  assert.equal(ansiHtml("<b>"), "&lt;b&gt;")
  assert.match(highlightCommand('echo "<test>"'), /&lt;test&gt;/)
})

test("命令输出保留多页参数，渲染失败或空图片时回退干净文本", async t => {
  const original = globalThis.logger
  t.after(() => { globalThis.logger = original })
  globalThis.logger = { warn() {} }
  const renderer = {
    screenshots(name, options) {
      assert.equal(name, "Code")
      assert.match(options.saveId, /^card-\d+$/)
      assert.equal(options.multiPageHeight, 20000)
      assert.equal(options.deviceScaleFactor, 3)
      assert.equal(options.baidu_latency, "12 ms")
      assert.match(options.Code, /color:/)
      return ["first", "second"]
    },
    screenshot() { throw new Error("render failed") }
  }
  const raw = "\x1b[32mok\x1b[0m"
  const opts = { latency: "12 ms", multiPage: true, scale: 3 }
  assert.deepEqual(await renderCodeOutput(renderer, "demo", raw, opts), ["first", "second"])
  renderer.screenshots = () => []
  assert.equal(await renderCodeOutput(renderer, "demo", raw, opts), "ok")
  assert.equal(await renderCodeOutput(renderer, "demo", raw, { latency: "12 ms" }), "ok")
})
