import { getBgData } from "../Model/Background.js"
import { withRenderSlot } from "../Model/RenderSlot.js"
import { cardTemplate } from "../Model/CardData.js"
import { readDocument } from "../Model/Document.js"
import { getBaiduLatency } from "../Model/latency.js"
import puppeteer from "../../../lib/puppeteer/puppeteer.js"

export class Markdown extends plugin {
  constructor() {
    super({
      name: "Markdown",
      dsc: "Markdown",
      event: "message",
      priority: 10,
      rule: [
        {
          reg: "^md.+",
          fnc: "Markdown"
        }
      ]
    })
  }

  async Markdown() {
    if (!this.e.isMaster) return false
    try {
      const { text } = await readDocument(this, this.e.msg.slice(2).trim())
      const { renderMarkdown } = await import("../Model/DocumentHighlight.js")
      const Markdown = renderMarkdown(text)
      const [background, baiduLatency] = await Promise.all([getBgData(), getBaiduLatency()])
      const img = await withRenderSlot(saveId => puppeteer.screenshot("Markdown", {
        ...cardTemplate("Markdown"), saveId, Markdown, background, baidu_latency: baiduLatency,
        pageGotoParams: { waitUntil: "networkidle2" }
      }))
      return this.reply(img || "生成图片失败，请检查渲染服务", true)
    } catch (error) {
      logger.error("[JiuLi-Plugin][Markdown] 预览失败", error)
      return this.reply(`预览失败：${error.message}`, true)
    }
  }
}
