import { getBgData } from "../Model/Background.js"
import { withRenderSlot } from "../Model/RenderSlot.js"
import { cardTemplate } from "../Model/CardData.js"
import { parseSourceCommand, readDocument } from "../Model/Document.js"
import { getBaiduLatency } from "../Model/latency.js"
import puppeteer from "../../../lib/puppeteer/puppeteer.js"

export class SourceCode extends plugin {
  constructor() {
    super({
      name: "SourceCode",
      dsc: "SourceCode",
      event: "message",
      priority: -Infinity,
      rule: [
        {
          reg: "^sc(\\d+~\\d+)?.+",
          fnc: "SourceCode"
        }
      ]
    })
  }

  async SourceCode() {
    if (!this.e.isMaster) return false
    try {
      const range = parseSourceCommand(this.e.msg)
      const { text, suffix } = await readDocument(this, range.target, range)
      const { renderSource } = await import("../Model/DocumentHighlight.js")
      const SourceCode = renderSource(text, suffix, range.start)
      const [bgData, baiduLatency] = await Promise.all([getBgData(), getBaiduLatency()])
      const img = await withRenderSlot(saveId => puppeteer.screenshots("SourceCode", {
        ...cardTemplate("SourceCode"), saveId, SourceCode, fileSuffix: suffix,
        multiPageHeight: 20000, bgData, baidu_latency: baiduLatency
      }))
      return this.reply(img || "生成图片失败，请检查渲染服务", true)
    } catch (error) {
      logger.error("[JiuLi-Plugin][SourceCode] 预览失败", error)
      return this.reply(`预览失败：${error.message}`, true)
    }
  }
}
