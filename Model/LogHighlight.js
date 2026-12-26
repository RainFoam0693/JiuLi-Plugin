import core from "highlight.js/lib/core";

// 使用独立的日志语法，避免逐行尝试全部编程语言，也不修改宿主的高亮配置。
const highlighter = core.newInstance();
highlighter.registerLanguage("jiuli-log", () => ({
  contains: [
    { scope: "keyword", match: /\b(?:TRACE|DEBUG|INFO|MARK|WARN|ERROR|FATAL)\b/i },
    { scope: "meta", match: /\b\d{2}:\d{2}:\d{2}(?:[.,]\d+)?/ },
    { scope: "number", match: /\b\d+(?:\.\d+)?\b/ },
    { scope: "string", match: /"[^"\n]*"/ }
  ]
}));

export function highlightLogLine(line) {
  return highlighter.highlight(line, { language: "jiuli-log" }).value;
}
