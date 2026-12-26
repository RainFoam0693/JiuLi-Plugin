import hljs from "highlight.js/lib/common"
import MarkdownIt from "markdown-it"

function highlight(text, language) {
  const lang = hljs.getLanguage(language) ? language : "plaintext"
  return hljs.highlight(text, { language: lang, ignoreIllegals: true }).value
}

const markdown = new MarkdownIt({ html: true, highlight })

export function renderMarkdown(text) {
  return markdown.render(text)
}

export function renderSource(text, suffix, start) {
  // 先整段高亮以保留多行注释等语法，再插入行号。长行自动换行时不重复计数。
  let number = start
  const marker = () => `<span class="line-number">${number++}</span>`
  return marker() + highlight(text.replace(/\r\n?/g, "\n"), suffix).replace(/\n/g, () => "\n" + marker())
}
