import assert from "node:assert/strict"
import test from "node:test"
import { clearPluginIndexCache, fetchPluginIndex } from "../Model/PluginIndex.js"
import { PLUGIN_SOURCES } from "../Model/PluginApi.js"

const response = items => ({ ok: true, json: async () => ({ data: { items } }) })
const item = name => ({ url: `https://github.com/author/${name}.git` })
const names = entries => entries.map(entry => entry.pathname)

test("索引并发共享，按地址去重，并兼容含对象作者和网页地址的条目", async t => {
  clearPluginIndexCache()
  t.after(clearPluginIndexCache)
  let count = 0
  const fetcher = async () => {
    count++
    return response([null, { url: "invalid" }, {
      url: "https://api.github.com/repos/author/demo",
      html_url: item("demo").url,
      owner: { login: "author" },
      name: "示例（sample）"
    }])
  }
  const results = await Promise.all(Array.from({ length: 10 }, () => fetchPluginIndex(fetcher)))
  const entries = await fetchPluginIndex(fetcher)
  assert.equal(count, PLUGIN_SOURCES.length)
  assert.ok(results.every(value => value === entries))
  assert.deepEqual(names(entries), ["demo"])
  assert.equal(entries[0].author, "author")
  assert.deepEqual(entries[0].aliases, ["sample", "author/demo"])
})

test("索引按分类回退并短期重试，全部失败时保留上次结果", async t => {
  let now = 0
  const original = Date.now
  Date.now = () => now
  clearPluginIndexCache()
  t.after(() => { Date.now = original; clearPluginIndexCache() })
  const offline = async () => { throw new Error("offline") }
  await assert.rejects(fetchPluginIndex(offline), /offline/)
  const get = (version, failures = []) => fetchPluginIndex(async url => {
    const i = PLUGIN_SOURCES.findIndex(source => source.url === url)
    if (failures.includes(i)) return offline()
    return response([item(version + i)])
  })
  assert.deepEqual(names(await get("a")), ["a0", "a1", "a2"])
  now += 600001
  assert.deepEqual(names(await get("b", [1])), ["b0", "a1", "b2"])
  assert.deepEqual(names(await get("c")), ["b0", "a1", "b2"])
  now += 60001
  assert.deepEqual(names(await get("c")), ["c0", "c1", "c2"])
  now += 600001
  assert.deepEqual(names(await fetchPluginIndex(offline)), ["c0", "c1", "c2"])
  now += 60001
  assert.deepEqual(names(await get("d")), ["d0", "d1", "d2"])
})

test("清缓存前的慢请求不会覆盖新索引或解除新请求的并发锁", async t => {
  clearPluginIndexCache()
  t.after(clearPluginIndexCache)
  let releaseOld, releaseNew
  const old = new Promise(resolve => { releaseOld = resolve })
  const fresh = new Promise(resolve => { releaseNew = resolve })
  const first = fetchPluginIndex(() => old)
  clearPluginIndexCache()
  const second = fetchPluginIndex(() => fresh)
  releaseOld(response([item("old")]))
  assert.deepEqual(names(await first), ["old"])
  const third = fetchPluginIndex(async () => response([item("unexpected")]))
  releaseNew(response([item("new")]))
  assert.deepEqual(names(await second), ["new"])
  assert.deepEqual(names(await third), ["new"])
})
