import core from "highlight.js/lib/core"

const language = process.platform === "win32" ? "powershell" : "bash"
const grammar = language === "powershell"
  ? await import("highlight.js/lib/languages/powershell")
  : await import("highlight.js/lib/languages/bash")
const highlighter = core.newInstance()
highlighter.registerLanguage(language, grammar.default)

export function highlightCommand(text) {
  return highlighter.highlight(text, { language }).value
}
