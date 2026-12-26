import { queryOnce, waitForQQ } from "./QQQuery.js"

const PROFILE_KEYS = [
  101, 102, 103, 105, 107, 20002, 20003, 20004,
  20009, 20011, 20020, 20021, 20026, 20031, 20037, 27394
]
const PROFILE_KEY_SET = new Set(PROFILE_KEYS)
const DATE_FORMATTER = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
})

export const QQ_REGISTRATION_RULE = /^#?QQ注册(?:时间|信息)?\s*(\d+)?\s*$/i

export function isICQQ (bot) {
  const adapterName = String(bot?.adapter?.name || "").toLowerCase()
  const versionName = String(bot?.version?.name || "").toLowerCase()
  return adapterName.includes("icqq") || versionName.includes("icqq")
}

export function supportsQQArchive (bot) {
  if (isICQQ(bot)) {
    return ["getProfile", "sendOidbSvcTrpcTcp", "getStrangerInfo", "pickUser"]
      .some(key => typeof bot[key] === "function" || typeof bot.sdk?.[key] === "function")
  }
  return typeof bot?.getStrangerInfo === "function" || hasOneBotApi(bot)
}

function hasOneBotApi (bot) {
  const names = [bot?.adapter?.name, bot?.version?.name, bot?.version?.app_name]
  return typeof bot?.sendApi === "function" && names.some(name => /napcat|onebot/i.test(name))
}

export async function fetchOneBotProfile (bot, target) {
  let response
  if (hasOneBotApi(bot)) {
    response = await bot.sendApi("get_stranger_info", { user_id: target, no_cache: true })
  } else if (typeof bot.getStrangerInfo === "function") {
    response = await bot.getStrangerInfo(target, true)
  } else {
    throw new Error("当前适配器未提供 get_stranger_info 接口")
  }
  if (!response || response.status === "failed" || response.retcode != null && Number(response.retcode) !== 0) {
    throw new Error(response?.message || response?.wording || "NapCat 用户资料接口查询失败")
  }
  const raw = response.data ?? response
  if (!raw || typeof raw !== "object") throw new Error("用户资料接口未返回有效数据")
  const birthday = raw.birthday || (Number(raw.birthday_year) > 0 && Number(raw.birthday_month) > 0 && Number(raw.birthday_day) > 0
    ? `${raw.birthday_year}-${String(raw.birthday_month).padStart(2, '0')}-${String(raw.birthday_day).padStart(2, '0')}` : undefined)
  return normalizeNativeProfile({ ...raw,
    level: raw.qqLevel ?? raw.qq_level ?? raw.level,
    signature: raw.longNick ?? raw.signature ?? raw.personalSign,
    birthday,
    regTimestamp: raw.reg_time ?? raw.regTimestamp ?? raw.registrationTime,
    avatarTimestamp: raw.avatar_changed_time ?? raw.avatarTimestamp
  })
}

export function getTargetQQ (event, match) {
  const atList = Array.isArray(event?.at) ? event.at : [event?.at]
  const at = atList.find(value => /^\d+$/.test(String(value || "")))
  const value = match?.[1] ?? at ?? event?.user_id
  if (!/^\d+$/.test(String(value || ""))) {
    return null
  }

  const target = Number(value)
  return Number.isSafeInteger(target) && target >= 10000 ? target : null
}

export async function queryQQArchive (bot, target, options) {
  // 仅共享适配器返回的资料。备注权限和最终展示内容始终按每条消息分别计算。
  const [profile, privileges, status] = await queryOnce(bot, `archive:${target}`, async () => {
    if (!isICQQ(bot)) return [await fetchOneBotProfile(bot, target), {}, null]
    return Promise.all([
      fetchICQQProfile(bot, target),
      waitForQQ(fetchPrivileges(bot, target), 9000).catch(() => ({})),
      waitForQQ(fetchStatus(bot, target), 3500).catch(() => null)
    ])
  })

  if (!cleanText(profile.nickname) && !normalizeTimestamp(profile.regTimestamp)) return null
  return formatArchive(bot, target, profile, privileges, status, options)
}

export function formatArchive (bot, target, profile, privileges = {}, status, { showRemark = false } = {}) {
  const registration = describeTimestamp(profile.regTimestamp, true)
  const avatarChanged = describeTimestamp(profile.avatarTimestamp)
  const value = toNumber(profile.level)
  const level = Number.isSafeInteger(value) && value >= 0 ? value : undefined
  const gender = formatGender(profile.sex)
  const regions = [profile.country, profile.province, profile.city].map(value => cleanText(value)).filter(Boolean)
  const location = [...new Set(regions)].join(" · ") || cleanText(profile.area) || "未公开"

  return {
    target,
    avatar: `https://q.qlogo.cn/g?b=qq&s=640&nk=${target}`,
    nickname: cleanText(profile.nickname) || "未知用户",
    relationship: getRelationship(bot, target, showRemark, profile.remark),
    status: formatStatus(status),
    level: level === undefined ? "未公开" : `LV${level}`,
    levelIcons: level === undefined ? "" : levelIcons(level),
    levelBadges: level === undefined ? [] : levelBadges(level),
    qid: cleanText(profile.QID) || "未设置",
    gender,
    age: formatAge(profile.age),
    birthday: formatBirthday(profile.birthday),
    location,
    school: cleanText(profile.school) || "未公开",
    mail: cleanText(profile.mail) || "未公开",
    signature: cleanText(profile.signature, 100) || "这个人很神秘，还没有写签名。",
    registrationTime: registration.time,
    registrationElapsed: registration.elapsed,
    avatarChanged: avatarChanged.time,
    businesses: Array.isArray(privileges.items) ? privileges.items : [],
    businessBadges: (privileges.badges || []).map(item => ({
      ...item,
      localIcon: /情侣\s*(?:SVIP|超级会员)/i.test(item.label) ? ""
        : /大王卡|大王超级会员|腾讯王卡/.test(item.label) ? "business-wk.png"
        : /QQ音乐超级会员/.test(item.label) ? "business-green_svip.png"
        : /豪华绿钻|绿钻/.test(item.label) ? "business-green.png"
        : /QQ大会员/.test(item.label) ? "business-bvip.png"
        : /豪华黄钻|黄钻/.test(item.label) ? "business-hz.png"
        : !/音乐/.test(item.label) && /超级会员/.test(item.label) ? "business-svip.png"
        : !/音乐/.test(item.label) && /QQ会员/.test(item.label) ? "business-vip.png" : ""
    })),
    businessAvailable: Boolean(privileges.available),
    generatedAt: DATE_FORMATTER.format(new Date())
  }
}

export function archiveToText (data) {
  const businesses = data.businessAvailable
    ? data.businesses.join(" | ") || "未查询到已开通业务"
    : "接口未确认开通状态"

  return [
    "QQ 账号档案",
    "━━━━━━━━━━━━",
    `昵称：${data.nickname}`,
    `账号：${data.target}`,
    `关系：${data.relationship}`,
    `状态：${data.status}`,
    `等级：${data.level}${data.levelIcons ? ` ${data.levelIcons}` : ""}`,
    `QID：${data.qid}`,
    `性别/年龄：${data.gender} / ${data.age}`,
    `生日：${data.birthday}`,
    `地区：${data.location}`,
    `学校：${data.school}`,
    `邮箱：${data.mail}`,
    `签名：${data.signature}`,
    "",
    "时间档案",
    "━━━━━━━━━━━━",
    `注册时间：${data.registrationTime}`,
    `注册至今：${data.registrationElapsed}`,
    `头像修改：${data.avatarChanged}`,
    "",
    "开通业务",
    "━━━━━━━━━━━━",
    businesses
  ].join("\n")
}

async function fetchICQQProfile (bot, target) {
  const client = bot?.sdk || bot
  const profile = {}
  // 各接口的资料可能不完整。只补缺失字段，避免空值覆盖已查到的昵称和等级。
  function supplement (fields) {
    for (const [key, value] of Object.entries(fields)) {
      if (value == null || (typeof value === "string" && !value.trim())) continue
      if (key === "regTimestamp" && !normalizeTimestamp(value)) continue
      profile[key] ??= value
    }
  }

  const getProfile = bindMethod(bot, "getProfile") || bindMethod(client, "getProfile")
  if (getProfile) {
    try {
      const data = await getProfile(target, profileParsers())
      if (data) supplement(normalizeNativeProfile(data))
      if (profile.regTimestamp && profile.nickname) return profile
    } catch (error) {
      logger.debug(`[JiuLi-Plugin][QQ账号档案] getProfile 降级：${error?.message || error}`)
    }
  }

  const sendOidb = bindMethod(client, "sendOidbSvcTrpcTcp") || bindMethod(bot, "sendOidbSvcTrpcTcp")
  if (sendOidb) {
    try {
      const response = await sendOidb("OidbSvcTrpcTcp.0xfe1_2", {
        1: [target],
        3: { 1: PROFILE_KEYS }
      }, { message_type: 0 })
      const fields = collectProfileFields(response, target)
      if (fields.size) supplement(normalizeFieldProfile(fields))
    } catch (error) {
      logger.debug(`[JiuLi-Plugin][QQ账号档案] 0xfe1_2 降级：${error?.message || error}`)
    }
  }

  // 当前 ICQQ 的基础资料接口只返回昵称、性别、年龄和地区。
  if (profile.nickname) return profile
  const getStrangerInfo = bindMethod(bot, "getStrangerInfo") || bindMethod(client, "getStrangerInfo")
  if (getStrangerInfo) {
    try {
      const basic = await getStrangerInfo(target)
      if (basic) supplement(normalizeNativeProfile(basic))
    } catch (error) {
      logger.debug(`[JiuLi-Plugin][QQ账号档案] getStrangerInfo 降级：${error?.message || error}`)
    }
  }
  if (!profile.nickname) {
    try {
      const pickUser = bindMethod(bot, "pickUser") || bindMethod(client, "pickUser")
      const basic = await pickUser?.(target)?.getSimpleInfo?.()
      if (basic) supplement(normalizeNativeProfile(basic))
    } catch (error) {
      logger.debug(`[JiuLi-Plugin][QQ账号档案] 基本资料查询失败：${error?.message || error}`)
    }
  }
  return profile
}

async function fetchStatus (bot, target) {
  const client = bot?.sdk || bot
  const getStatusInfo = bindMethod(bot, "getStatusInfo") || bindMethod(client, "getStatusInfo")
  if (!getStatusInfo) {
    return null
  }
  try {
    return await getStatusInfo(target)
  } catch {
    return null
  }
}

// 业务对比目录不是已开通清单。只接受目标账号 guest 字段的明确开通状态。
export function parseConfirmedMemberships (data) {
  if (!data || data.code != null && Number(data.code) !== 0 || data.retcode != null && Number(data.retcode) !== 0) {
    return { available: false, items: [], badges: [] }
  }
  const list = data?.data?.comparePrivileges
  if (!Array.isArray(list)) return { available: false, items: [], badges: [] }
  const badges = []
  let unknown = false
  for (const item of list) {
    const name = cleanText(item?.guestName)
    // 游戏等级、游戏特权和机器人自身的会员资料不能代表对方会员状态。
    const isCoupleSvip = /^(?:QQ\s*)?情侣\s*(?:SVIP|超级会员)(?:\s*(?:权益|特权))?$/i.test(name)
    if (!name || (!isCoupleSvip && (!/会员|黄钻|绿钻|红钻|蓝钻|粉钻|紫钻/.test(name) || /游戏|特权|领取|体验/.test(name)))) continue
    const state = item.guestIsVip ?? item.guestIsOpen ?? item.guestIsValid ?? item.guestIsActive
    const active = state === true || state === 1 || state === '1'
    const inactive = state === false || state === 0 || state === '0' || state === -1 || state === '-1'
    if (!active) { if (!inactive) unknown = true; continue }
    const level = toNumber(item.guestLevel)
    const yearly = item.guestIsYear === true || item.guestIsYear === 1 || item.guestIsYear === '1'
    const validLevel = Number.isInteger(level) && level > 0
    const suffix = isCoupleSvip ? '' : (validLevel ? ` LV${level}` : '')
    const label = `${yearly ? '年费 ' : ''}${name}${suffix}`
    let icon = ""
    if (isCoupleSvip) {
      try {
        const url = new URL(String(item.guestSmallIcon || item.smallIcon || item.guestIcon || item.icon || item.iconUrl || item.logo || "").replace(/^\/\//, "https://"))
        if (url.protocol === "https:" && /(?:^|\.)(?:qq\.com|gtimg\.cn|qpic\.cn|cdn-go\.cn)$/.test(url.hostname)) icon = url.href
      } catch {}
    }
    if (!badges.some(badge => badge.label === label)) badges.push({ label, icon })
  }
  return { available: badges.length > 0 || !unknown, items: badges.map(item => item.label), badges }
}

async function fetchPrivileges (bot, target) {
  const client = bot?.sdk || bot
  const getCookies = bindMethod(bot, "getCookies") || bindMethod(client, "getCookies")
  try {
    let cookieText = getCookies ? await getCookies("vip.qq.com") : client?.cookies?.["vip.qq.com"]
    cookieText = cookieText?.cookies || cookieText?.cookie || cookieText
    const pskey = String(cookieText || "").match(/(?:^|;\s*)p_skey=([^;]+)/)?.[1]
    if (!pskey) {
      return { available: false, items: [] }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      const response = await fetch(`https://club.vip.qq.com/api/getPrivileges?g_tk=${getGTK(pskey)}&friend=${target}&isNewConfig=true`, {
        headers: {
          Cookie: `uin=${client.uin || bot.uin}; p_uin=${client.uin || bot.uin}; p_skey=${pskey}`,
          "User-Agent": "Mozilla/5.0 QQ/9.1",
          Referer: "https://club.vip.qq.com/"
        },
        signal: controller.signal
      })
      if (!response.ok) {
        return { available: false, items: [] }
      }

      const data = await response.json()
      return parseConfirmedMemberships(data)
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    logger.debug(`[JiuLi-Plugin][QQ账号档案] 会员业务查询降级：${error?.message || error}`)
    return { available: false, items: [] }
  }
}

function bindMethod (target, key) {
  return typeof target?.[key] === "function" ? target[key].bind(target) : null
}

function profileParsers () {
  return {
    103: { key: "remark", parse: decodeText },
    20003: { key: "country", parse: decodeText },
    20004: { key: "province", parse: decodeText },
    20020: { key: "city", parse: decodeText },
    20009: { key: "sexCode", parse: value => toNumber(value) },
    20011: { key: "mail", parse: decodeText },
    20021: { key: "school", parse: decodeText },
    20031: { key: "birthday", parse: parseBirthday }
  }
}

function normalizeNativeProfile (profile) {
  return {
    nickname: profile.nickname || profile.nick,
    level: profile.level ?? profile.qqLevel,
    QID: profile.QID || profile.qid,
    signature: profile.signature || profile.personalSign,
    remark: profile.remark,
    sex: profile.sexCode ?? profile.sex ?? profile.gender,
    age: profile.age,
    birthday: profile.birthday,
    country: profile.country,
    province: profile.province,
    city: profile.city,
    area: profile.area,
    school: profile.school,
    mail: profile.mail || profile.email,
    regTimestamp: profile.regTimestamp ?? profile.registrationTime ?? profile.reg_time,
    avatarTimestamp: profile.avatar?.changeTimestamp ?? profile.avatarTimestamp
  }
}

function normalizeFieldProfile (fields) {
  return {
    nickname: decodeText(fields.get(20002)),
    level: fields.get(105),
    QID: decodeText(fields.get(27394)),
    signature: decodeText(fields.get(102)),
    remark: decodeText(fields.get(103)),
    sex: fields.get(20009),
    age: fields.get(20037),
    birthday: parseBirthday(fields.get(20031)),
    country: decodeText(fields.get(20003)),
    province: decodeText(fields.get(20004)),
    city: decodeText(fields.get(20020)),
    school: decodeText(fields.get(20021)),
    mail: decodeText(fields.get(20011)),
    regTimestamp: fields.get(20026),
    avatarTimestamp: fields.get(101)?.[3]
  }
}

function collectProfileFields (response, target) {
  const result = new Map()
  // ICQQ Proto 的数字字段可能在原型上。按 SDK 的资料分组读取，兼容单条和数组。
  const profiles = [response?.[1]].flat()
  const entry = profiles.find(item => Number(item?.[3]) === target)
    ?? (profiles.length === 1 && profiles[0]?.[3] == null ? profiles[0] : null)
  const props = entry?.[2]
  const fields = Array.isArray(response) ? response : [props?.[1], props?.[2]].flat()
  for (const field of fields) {
    const key = Number(field?.[1])
    if (PROFILE_KEY_SET.has(key) && field[2] != null) result.set(key, field[2])
  }
  return result
}

function decodeText (value) {
  if (typeof value === "string") {
    return value
  }
  if (value instanceof Uint8Array) {
    return new TextDecoder().decode(value)
  }
  return value === undefined || value === null ? "" : String(value)
}

function parseBirthday (value) {
  if (typeof value === "string") {
    return value
  }
  const bytes = value instanceof Uint8Array ? value : value?.toBuffer?.()
  const [year, month, day] = bytes?.length >= 4
    ? [(bytes[0] << 8) | bytes[1], bytes[2], bytes[3]]
    : [value?.year, value?.month, value?.day].map(Number)
  if (!Number.isInteger(month) || month < 1 || month > 12 ||
      !Number.isInteger(day) || day < 1 || day > 31) {
    return ""
  }
  return `${year || "----"}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

function toNumber (value) {
  if (value == null || typeof value === "string" && !value.trim()) return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function normalizeTimestamp (value) {
  let timestamp = toNumber(value)
  if (!timestamp || timestamp < 1) {
    return undefined
  }
  if (timestamp < 10 ** 11) {
    timestamp *= 1000
  }
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? undefined : date
}

export function describeTimestamp (value, includeElapsed = false) {
  const date = normalizeTimestamp(value)
  if (!date) {
    return { time: "协议未返回", elapsed: "协议未返回" }
  }
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000))
  return {
    time: DATE_FORMATTER.format(date),
    elapsed: includeElapsed ? `${days.toLocaleString("zh-CN")} 天（约 ${(days / 365.2425).toFixed(1)} 年）` : ""
  }
}

function formatGender (value) {
  if (value === 1 || value === "male" || value === "男") {
    return "男"
  }
  if (value === 2 || value === "female" || value === "女") {
    return "女"
  }
  return "未公开"
}

function formatStatus (info) {
  if (!info) {
    return "协议未返回"
  }
  const code = toNumber(info.onlineStatus ?? info.status)
  const labels = {
    0: "离线",
    11: "在线",
    31: "离开",
    41: "隐身",
    50: "忙碌",
    60: "Q我吧",
    70: "请勿打扰"
  }
  const status = labels[code] || (code === undefined ? "未知" : `未知(${code})`)
  const device = cleanText(info.termDesc, 24)
  return device ? `${status} · ${device}` : status
}

function getRelationship (bot, target, showRemark, remark) {
  const client = bot?.sdk || bot
  const friends = bot?.fl || client?.fl
  const isFriend = typeof friends?.has === "function" && friends.has(target)
  if (!isFriend) {
    return "非机器人好友"
  }
  if (!showRemark) return "机器人好友"
  const friendRemark = cleanText(remark || friends.get(target)?.remark)
  return friendRemark ? `机器人好友（备注：${friendRemark}）` : "机器人好友"
}

function formatBirthday (value) {
  const birthday = cleanText(parseBirthday(value))
  return birthday || "未公开"
}

function formatAge (value) {
  const age = toNumber(value)
  return age === undefined || age <= 0 ? "未公开" : `${age} 岁`
}

function cleanText (value, maxLength = 40) {
  const text = decodeText(value).replace(/[\r\n\t]+/g, " ").trim()
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}

function getGTK (pskey) {
  let hash = 5381
  for (const char of pskey) {
    hash = hash * 33 + char.charCodeAt(0)
    if (hash > 0x7fffffff) {
      hash &= 0x7fffffff
    }
  }
  return hash
}

function levelIcons (level) {
  if (!Number.isInteger(level) || level < 0) {
    return ""
  }
  return levelCounts(level).filter(item => item.count > 0).map(item => `${item.label}×${item.count}`).join(" ")
}

function levelBadges (level) {
  if (!Number.isInteger(level) || level < 0) {
    return []
  }
  const counts = levelCounts(level)
  // 异常等级只显示数字，避免按协议异常值分配大量图标。
  if (counts.reduce((total, item) => total + item.count, 0) > 32) return []
  return counts.flatMap(item => Array.from({ length: item.count }, () => ({
    icon: item.icon,
    label: item.label
  })))
}

function levelCounts (level) {
  const remaining = level % 256
  return [
    { icon: "time-penguin.png", label: "时光企鹅", count: Math.floor(level / 256) },
    { icon: "crown.png", label: "皇冠", count: Math.floor(remaining / 64) },
    { icon: "sun.png", label: "太阳", count: Math.floor((remaining % 64) / 16) },
    { icon: "moon.png", label: "月亮", count: Math.floor((remaining % 16) / 4) },
    { icon: "star.png", label: "星星", count: remaining % 4 }
  ]
}
