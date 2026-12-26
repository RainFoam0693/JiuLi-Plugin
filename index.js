import fs from "node:fs/promises"

logger.info(logger.yellow("- 正在加载 JiuLi-Plugin"))

if (Number(process.versions.node.split(".")[0]) < 18)
  throw Error(`Node.js ${process.version} < v18`)

global.segment ??= (await import("oicq")).segment

if (!Bot.makeForwardArray) {
  const { makeForwardMsg } = (await import("../../lib/common/common.js")).default
  Bot.makeForwardArray = msg => makeForwardMsg({}, msg)
}

Bot.sleep ??= (time, promise) => {
  let timer
  const delay = new Promise(resolve => { timer = setTimeout(resolve, time) })
  if (!promise) return delay
  return Promise.race([promise, delay]).finally(() => clearTimeout(timer))
}

Bot.download ??= (await import("../../lib/common/common.js")).default.downFile

Bot.String ??= (data, opts) => {
  switch (typeof data) {
    case "string":
      return data
    case "function":
      return String(data)
    case "object":
      if (data instanceof Error)
        return data.stack
      if (Buffer.isBuffer(data))
        return String(data)
  }

  try {
    return JSON.stringify(data, undefined, opts)
  } catch (err) {
    if (typeof data?.toString == "function")
      return String(data)
    else
      return "[object null]"
  }
}

Bot.Loging ??= Bot.String

if (!Bot.exec) {
  const { exec, execFile } = await import("node:child_process")
  Bot.exec = (cmd, opts = {}) => new Promise(resolve => {
    const name = logger.cyan(Bot.String(cmd))
    logger[opts.quiet ? "debug" : "mark"]("[执行命令]", name)
    opts = { ...opts, encoding: opts.encoding ?? "buffer" }
    const callback = (error, stdout, stderr) => {
      const raw = { stdout, stderr }
      stdout = String(stdout).trim()
      stderr = String(stderr).trim()
      resolve({ error, stdout, stderr, raw })
      logger[opts.quiet ? "debug" : "mark"](`[执行命令] ${name} ${logger.green(`[完成${Date.now()-start_time}ms]`)} ${stdout?`\n${stdout}`:""}${stderr?logger.red(`\n${stderr}`):""}`)
      if (error) logger[opts.quiet ? "debug" : "error"]("[执行命令]", error)
    }
    const start_time = Date.now()
    if (Array.isArray(cmd)) {
      const [file, ...args] = cmd
      execFile(file, args, opts, callback)
    } else
      exec(cmd, opts, callback)
  })
}

Bot.fsStat ??= async path => {
  try {
    return await fs.stat(path)
  } catch (error) {
    logger.trace("获取", path, "状态错误", error)
    return false
  }
}

Bot.glob ??= async (path, opts = {}) => {
  if (!opts.force && await Bot.fsStat(path))
    return [path]
  if (!fs.glob) return []
  const array = []
  try {
    for await (const i of fs.glob(path, opts))
      array.push(i)
  } catch (err) {
    logger.error("匹配", path, "错误", err)
  }
  return array
}

const directory = new URL("./Apps/", import.meta.url)
const files = (await fs.readdir(directory, { withFileTypes: true }))
  .filter(entry => (entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith(".js"))
  .map(entry => entry.name)
  .sort()

const results = await Promise.allSettled(files.map(async file => {
  const name = file.slice(0, -3)
  const module = await import(new URL(encodeURIComponent(file), directory))
  if (typeof module[name] !== "function") throw new Error(`${file} 缺少同名应用类 ${name}`)
  return [name, module[name]]
}))

const loaded = []
for (const [index, result] of results.entries()) {
  if (result.status === "fulfilled") loaded.push(result.value)
  else logger.error(`[JiuLi-Plugin] 载入应用失败：${files[index]}`, result.reason)
}

export const apps = Object.fromEntries(loaded)
const failed = files.length - loaded.length
const summary = `JiuLi-Plugin 加载完成：${loaded.length}/${files.length} 个应用`
if (failed) logger.warn(`${summary}，${failed} 个失败，请检查上方错误`)
else logger.info(logger.green(summary))
