import { stripVTControlCharacters } from "node:util"
import { AnsiUp } from "ansi_up"
import { getBgData } from "./Background.js"
import { codeCardData } from "./CardData.js"
import { getBaiduLatency } from "./latency.js"

export function ansiHtml(text) {
  // AnsiUp 会记住没有结束的颜色和样式，不能在不同消息之间共享实例。
  return new AnsiUp().ansi_to_html(String(text))
}

export async function renderCodeOutput(renderer, command, output, options = {}) {
  const text = String(output)
  try {
    const [background, latency] = await Promise.all([
      options.background ? getBgData() : "",
      options.latency ?? getBaiduLatency()
    ])
    const html = ansiHtml(text)
    const code = options.format ? options.format(html) : html
    const data = {
      ...codeCardData(command, code, latency),
      bgData: background,
      bgAvailable: Boolean(background)
    }
    if (options.scale) data.deviceScaleFactor = options.scale
    const image = options.multiPage
      ? await renderer.screenshots("Code", { ...data, multiPageHeight: 20000 })
      : await renderer.screenshot("Code", data)
    if (Array.isArray(image) ? image.length : image) return image
  } catch (error) {
    logger.warn(`[JiuLi-Plugin] 输出截图失败：${error.message}`)
  }
  return stripVTControlCharacters(text) || "没有可展示的输出"
}
