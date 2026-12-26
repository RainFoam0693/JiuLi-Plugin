import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)

async function readTheme(name) {
  try {
    return await readFile(require.resolve(`highlight.js/styles/${name}.min.css`), "utf8")
  } catch {
    return ""
  }
}

const [darkTheme, sourceTheme, framework] = await Promise.all([
  readTheme("tokyo-night-dark"), readTheme("atom-one-dark"), readFrameworkInfo()
])

export function cardTemplate(name) {
  const htmlDir = fileURLToPath(new URL(`../Resources/${name}/`, import.meta.url))
  return { htmlDir, tplFile: htmlDir + name + ".html", highlightCss: name === "SourceCode" ? sourceTheme : darkTheme }
}

async function readFrameworkInfo() {
  try {
    const { name, version } = JSON.parse(await readFile("package.json", "utf8"))
    return {
      yunzai_name: (name || "unknown").replace(/(^|-)([^-])/g, (_, prefix, char) => prefix + char.toUpperCase()),
      yunzai_version: version || "unknown"
    }
  } catch {
    return { yunzai_name: "unknown", yunzai_version: "unknown" }
  }
}

export function frameworkInfo() {
  return { ...framework }
}

export function codeCardData(cmd, Code, baiduLatency) {
  return { ...cardTemplate("Code"), ...frameworkInfo(), cmd, Code, baidu_latency: baiduLatency }
}
