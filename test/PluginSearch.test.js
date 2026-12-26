import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { isProtectedDirectory, loadInstalledPage } from "../Model/InstalledPlugins.js"
import { buildMarketPage, buildSearchPages, parseRepositorySearch, searchRepositories } from "../Model/PluginSearch.js"

const entries = Array.from({ length: 32 }, (_, index) => ({
  pathname: "demo" + index,
  url: `https://${index % 2 ? "github.com" : "gitcode.net"}/team/demo${index}`,
  aliases: ["测试"]
}))

test("搜索只展示前 30 项，市场末页保留全局序号", () => {
  const pages = buildSearchPages(entries, "测试", "now")
  assert.equal(pages.length, 5)
  assert.equal(pages[4].shown, 30)
  assert.equal(pages[4].total, 32)
  assert.equal(pages[4].plugins.at(-1).number, "30")
  const last = buildMarketPage(entries, 6)
  assert.deepEqual([last.start, last.end], [31, 32])
  assert.equal(last.plugins[0].number, "31")
  assert.equal(last.plugins[1].command, "#安装插件 demo31")
  assert.equal(buildMarketPage(entries, 7), null)
  assert.equal(buildMarketPage(entries, 1.1), null)
})

test("平台取自指令本身，支持大小写、别名与 GitCode 两种域名", () => {
  assert.deepEqual(parseRepositorySearch("#GitCode搜索 github"), { platform: "GitCode", keyword: "github" })
  const repos = searchRepositories(entries, parseRepositorySearch("#搜索GitCode仓库 测试"))
  assert.equal(repos.length, 15)
  assert.ok(repos.every(item => item.platform === "GitCode"))
  assert.equal(searchRepositories(entries, parseRepositorySearch("#搜索仓库 dEmO31"))[0].platform, "GitHub")
  assert.equal(parseRepositorySearch("#搜索插件"), null)
})

test("仅填充可见页，跳过保护目录、损坏文件和无效页，索引异常仍可翻页", async t => {
  const pluginsDir = await fs.mkdtemp(path.join(os.tmpdir(), "jiuli-local-"))
  t.after(() => fs.rm(pluginsDir, { recursive: true, force: true }))
  const config = { pluginsDir, protectedPlugins: ["core"] }
  for (const name of ["core", "config", "logs", "node_modules", ".cache", "a", "b", "c", "d", "e", "f", "g", "h"]) {
    await fs.mkdir(path.join(pluginsDir, name))
    await fs.writeFile(path.join(pluginsDir, name, "package.json"),
      name === "h" ? "invalid" : JSON.stringify({ name: "local-" + name, author: { name: "user" } }))
  }
  let calls = 0
  const fetchIndex = async () => {
    calls++
    return [{ pathname: "other", aliases: ["G"], pluginname: "remote" }]
  }
  const missing = await loadInstalledPage(config, 3, fetchIndex)
  assert.equal(missing.data, null)
  assert.equal(calls, 0)
  const { data, entries } = await loadInstalledPage(config, 2, fetchIndex)
  assert.equal(entries[0].pluginname, undefined)
  assert.equal(entries.length, 8)
  assert.equal(data.plugins[0].name, "remote")
  assert.equal(data.plugins[0].command, "#卸载插件 g")
  assert.equal(data.plugins[1].name, "h")
  const local = await loadInstalledPage(config, 2, async () => { throw new Error("offline") })
  assert.equal(local.data.plugins[0].name, "local-g")
  assert.equal(local.data.plugins[0].author, "user")
})

test("保护配置、日志和宿主保留目录，包括大小写不同的名称", () => {
  for (const name of ["Config", "logs", "node_modules", ".git", "CORE", "data", "temp"]) {
    assert.equal(isProtectedDirectory(name, ["core"]), true)
  }
  assert.equal(isProtectedDirectory("my-config", ["core"]), false)
})
