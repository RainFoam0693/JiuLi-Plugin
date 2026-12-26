import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { parse, stringify } from 'yaml'

const execFileAsync = promisify(execFile)
export const jmPluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configPath = path.join(jmPluginRoot, 'config', 'JM.yaml')
export const jmLocalConfigPath = path.join(jmPluginRoot, 'config', 'JM.local.yaml')
export const jmDataDir = path.join(jmPluginRoot, 'data', 'JM')
export const jmComicConfigPath = path.join(jmPluginRoot, 'config', 'JMComic.yml')
const legacyJmComicConfigPath = path.join(jmPluginRoot, 'config', 'JMComic.yaml')

const defaults = {
  allowMaster: true,
  users: [],
  pythonCommand: '',
  jmcomicCommand: 'jmcomic',
  cacheLimit: 5,
  features: { download: true, search: true, rank: true },
}

function readYaml(file) {
  if (!fs.existsSync(file)) return {}
  const value = parse(fs.readFileSync(file, 'utf8'))
  if (value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path.basename(file)} 配置格式错误`)
  return value
}

export function readJmConfig() {
  if (!fs.existsSync(configPath)) {
    fs.mkdirSync(path.dirname(configPath), { recursive: true })
    fs.writeFileSync(configPath, stringify(defaults), 'utf8')
  }
  const config = { ...defaults, ...readYaml(configPath) }
  const local = readYaml(jmLocalConfigPath)
  config.allowMaster = local.allowMaster ?? config.allowMaster
  config.users = [...new Set((Array.isArray(local.users) ? local.users : Array.isArray(config.users) ? config.users : []).map(String))]
  config.features = { ...defaults.features, ...(config.features || {}), ...(local.features || {}) }
  config.cacheLimit = Math.max(1, Math.min(50, Math.trunc(Number(config.cacheLimit)) || defaults.cacheLimit))
  return config
}

/** 每条指令只读取一次配置，白名单、开关与执行参数使用同一份设置。 */
export function authorizedJmConfig(e) {
  try {
    const config = readJmConfig()
    if ((config.allowMaster === true && e?.isMaster === true) || config.users.includes(String(e?.user_id ?? ''))) {
      return config
    }
  } catch (error) {
    logger.error('[JM] 读取权限配置失败：', error)
  }
  return null
}

let initializing
export function ensureJmComicConfig() {
  initializing ??= initializeConfig().finally(() => { initializing = undefined })
  return initializing
}

async function initializeConfig() {
  await fs.promises.mkdir(jmDataDir, { recursive: true })
  try {
    await fs.promises.access(jmComicConfigPath)
  } catch {
    try {
      await fs.promises.rename(legacyJmComicConfigPath, jmComicConfigPath)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  // 配置损坏时保留原文件，让调用者记录错误。
  const config = readYaml(jmComicConfigPath)
  if (!Object.keys(config).length) {
    const initial = {
      log: true,
      client: { retry_times: 5 },
      download: {
        cache: true,
        image: { decode: true, suffix: '.jpg' },
        threading: { image: 25 },
      },
      dir_rule: { base_dir: jmDataDir, rule: 'Bd_Ptitle' },
    }
    await fs.promises.writeFile(jmComicConfigPath, stringify(initial), 'utf8')
  } else if (!config.dir_rule?.base_dir) {
    config.dir_rule ||= {}
    config.dir_rule.base_dir = jmDataDir
    config.dir_rule.rule ||= 'Bd_Ptitle'
    await fs.promises.writeFile(jmComicConfigPath, stringify(config), 'utf8')
  }
  return jmComicConfigPath
}

async function execute(command, args, options = {}) {
  return execFileAsync(command, args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeout ?? 120_000,
    windowsHide: true,
  })
}

export async function runJmcomic(args, options = {}) {
  const config = options.config ?? readJmConfig()
  return execute(config.jmcomicCommand || 'jmcomic', args, options)
}

export async function runPython(scriptName, args = [], options = {}) {
  const config = options.config ?? readJmConfig()
  const scriptPath = path.join(jmPluginRoot, 'Python', scriptName)
  const configured = String(config.pythonCommand || '').trim()
  const candidates = configured
    ? [[configured, []]]
    : process.platform === 'win32'
      ? [['py', ['-3']], ['python3', []], ['python', []]]
      : [['python3', []], ['python', []]]

  let lastError
  for (const [command, prefix] of candidates) {
    try {
      return await execute(command, [...prefix, scriptPath, ...args], options)
    } catch (error) {
      lastError = error
      if (error.code !== 'ENOENT') throw error
    }
  }
  throw lastError || new Error('未找到 Python 3，请在 config/JM.yaml 配置 pythonCommand')
}

export async function runUtility(command, args, options = {}) {
  return execute(command, args, options)
}

export { sendFile as sendJmFile } from './FileTransfer.js'

export async function sendJmResults(e, results, title, nickname) {
  const entries = []
  for (let i = 0; i < results.length; i += 10) {
    entries.push({
      nickname: e.sender?.nickname || nickname,
      user_id: e.user_id,
      message: results.slice(i, i + 10).join('\n')
    })
  }
  return sendJmForward(e, entries, `${title}\n\n${results.join('\n')}`)
}

// 兼容单独调用模型工具的旧插件。
export function canUseJm(e) {
  return Boolean(authorizedJmConfig(e))
}

export function isJmFeatureEnabled(feature) {
  return readJmConfig().features[feature] !== false
}

export async function sendJmForward(e, entries, fallbackText) {
  const target = e?.isGroup ? e.group : e.friend
  if (typeof target?.makeForwardMsg !== 'function') return e.reply(fallbackText, true)
  return e.reply(await target.makeForwardMsg(entries))
}
