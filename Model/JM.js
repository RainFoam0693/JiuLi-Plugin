import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { parse, stringify } from 'yaml'

const execFileAsync = promisify(execFile)
export const jmPluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// 机器人根目录（plugins 的上一级）。jmcomic 会相对 Python 进程 cwd 解析 dir_rule.base_dir，
// 这里统一以机器人根目录为基准，写入配置的相对路径和运行时的 cwd 才能保持一致。
export const jmBotRoot = path.resolve(jmPluginRoot, '..', '..')
const configPath = path.join(jmPluginRoot, 'config', 'JM.yaml')
export const jmLocalConfigPath = path.join(jmPluginRoot, 'config', 'JM.local.yaml')
export const jmDataDir = path.join(jmPluginRoot, 'data', 'JM')
export const jmComicConfigPath = path.join(jmPluginRoot, 'config', 'JMComic.yml')
// 写入 JMComic.yml 的相对路径（相对机器人根目录，统一使用 /）。例如 plugins/JiuLi-Plugin/data/JM
// 同时兼容 Windows 的 \ 与 Linux 的 / 分隔符。
export const jmRelativeDataDir = path.relative(jmBotRoot, jmDataDir).split(/[\\/]+/).join('/')
// 判断两个配置路径是否等价时忽略 / 与 \ 的差异
function sameConfigPath(a, b) {
  return String(a ?? '').trim().split(/[\\/]+/).join('/') === String(b ?? '').trim().split(/[\\/]+/).join('/')
}
const legacyJmComicConfigPath = path.join(jmPluginRoot, 'config', 'JMComic.yaml')

const defaults = {
  allowMaster: true,
  users: [],
  pythonCommand: '',
  jmcomicCommand: 'jmcomic',
  img2pdfCommand: 'img2pdf',
  qpdfCommand: 'qpdf',
  cacheLimit: 5,
  features: { download: true, search: true, rank: true },
}

function readYaml(file) {
  if (!fs.existsSync(file)) return {}
  const value = parse(fs.readFileSync(file, 'utf8'))
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

export function readJmConfig() {
  fs.mkdirSync(path.dirname(configPath), { recursive: true })
  if (!fs.existsSync(configPath)) fs.writeFileSync(configPath, stringify(defaults), 'utf8')
  const config = { ...defaults, ...readYaml(configPath) }
  const local = readYaml(jmLocalConfigPath)
  config.allowMaster = local.allowMaster ?? config.allowMaster
  // 本地配置可以覆盖外部命令路径（jmcomic / img2pdf / qpdf / python）
  for (const key of ['pythonCommand', 'jmcomicCommand', 'img2pdfCommand', 'qpdfCommand']) {
    const value = local[key]
    if (value !== undefined && value !== null && String(value).trim() !== '') config[key] = String(value).trim()
  }
  config.users = [...new Set((Array.isArray(local.users) ? local.users : Array.isArray(config.users) ? config.users : []).map(String))]
  config.features = { ...defaults.features, ...(config.features || {}), ...(local.features || {}) }
  config.cacheLimit = Math.max(1, Math.min(50, Number(config.cacheLimit) || defaults.cacheLimit))
  return config
}

export function isJmFeatureEnabled(feature) {
  const config = readJmConfig()
  return config.features?.[feature] !== false
}

export function canUseJm(e) {
  try {
    const config = readJmConfig()
    return (config.allowMaster === true && e?.isMaster === true) || config.users.includes(String(e?.user_id ?? ''))
  } catch (error) {
    logger.error('[JM] 读取权限配置失败：', error)
    return false
  }
}

export async function ensureJmComicConfig() {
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
  let config
  try {
    config = readYaml(jmComicConfigPath)
  } catch {
    config = {}
  }
  let changed = false
  if (!Object.keys(config).length) {
    config = {
      log: true,
      client: { retry_times: 5 },
      download: {
        cache: true,
        image: { decode: true, suffix: '.jpg' },
        threading: { image: 25 },
      },
      dir_rule: { base_dir: jmRelativeDataDir, rule: 'Bd_Ptitle' },
    }
    changed = true
  } else {
    config.dir_rule ||= {}
    // base_dir 必须指向插件自己的 data/JM（下载后会从这里查找图片），
    // 同时改写成相对路径，避免换机器/换目录后仍指向旧宿主的绝对路径。
    if (!sameConfigPath(config.dir_rule.base_dir, jmRelativeDataDir)) {
      config.dir_rule.base_dir = jmRelativeDataDir
      changed = true
    }
    if (!config.dir_rule.rule) {
      config.dir_rule.rule = 'Bd_Ptitle'
      changed = true
    }
  }
  if (changed) await fs.promises.writeFile(jmComicConfigPath, stringify(config), 'utf8')
  return jmComicConfigPath
}

async function execute(command, args, options = {}) {
  return execFileAsync(command, args, {
    cwd: options.cwd ?? process.cwd(),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeout ?? 120_000,
    windowsHide: true,
  })
}

// 命令解析：纯命令名（如 python、jmcomic）交给系统 PATH 查找；
// 带路径分隔符的相对路径（如 data/tools/jm-venv/Scripts/python.exe）统一相对机器人根目录解析。
// 同时兼容 / 与 \ 两种分隔符（Linux 与 Windows 的路径差异），并转换为当前平台的分隔符。
function resolveCommand(command) {
  const value = String(command || '').trim()
  if (!value) return value
  if (path.isAbsolute(value)) return path.normalize(value)
  const isPathLike = value.startsWith('.') || value.includes('/') || value.includes('\\')
  if (!isPathLike) return value
  const native = value.split(/[\\/]+/).join(path.sep)
  return path.resolve(jmBotRoot, native)
}

export async function runJmcomic(args, options = {}) {
  const config = readJmConfig()
  // 固定以机器人根目录为 cwd，使配置中的相对 base_dir 不依赖宿主启动目录。
  return execute(resolveCommand(config.jmcomicCommand || 'jmcomic'), args, { ...options, cwd: jmBotRoot })
}

export async function runPython(scriptName, args = [], options = {}) {
  const config = readJmConfig()
  const scriptPath = path.join(jmPluginRoot, 'Python', scriptName)
  const configured = resolveCommand(config.pythonCommand)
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

const utilityCommands = { img2pdf: 'img2pdfCommand', qpdf: 'qpdfCommand' }

export async function runUtility(command, args, options = {}) {
  const config = readJmConfig()
  const resolved = resolveCommand(config[utilityCommands[command]] || command)
  return execute(resolved, args, options)
}

export async function sendJmFile(e, filePath) {
  const target = e?.isGroup ? e.group : e.friend
  if (typeof target?.sendFile === 'function') return target.sendFile(filePath)
  if (e?.isGroup && typeof target?.fs?.upload === 'function') return target.fs.upload(filePath)
  throw new Error(e?.isGroup ? '当前群适配器不支持发送文件' : '当前私聊适配器不支持发送文件')
}

export async function sendJmForward(e, entries, fallbackText) {
  const target = e?.isGroup ? e.group : e.friend
  if (typeof target?.makeForwardMsg === 'function') {
    return e.reply(await target.makeForwardMsg(entries))
  }
  return e.reply(fallbackText, true)
}
