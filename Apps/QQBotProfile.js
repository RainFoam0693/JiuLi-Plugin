import { officialRoute } from "../Model/CodeMessageRewrite.js"
import { getTargetQQ, isICQQ, queryQQSummary } from "../Model/QQRegistrationTime.js"

const command = /^#查询机器人\s*(\d+)?\s*$/
const escapeCell = value => String(value).replace(/[\\|`*_\[\]<>]/g, "\\$&").replace(/[\r\n]+/g, " ")

export class QQBotProfile extends plugin {
  constructor () {
    super({
      name: "QQ资料查询",
      event: "message",
      priority: -Infinity,
      rule: [{ reg: command, fnc: "query" }]
    })
  }

  async query (e) {
    const match = command.exec(e.msg)
    const target = (match?.[1] || e.at) && getTargetQQ({ ...e, user_id: undefined }, match)
    if (!target) {
      await e.reply("请输入正确的 QQ 号，例如 #查询机器人 2854202840", true)
      return true
    }

    const bot = isICQQ(e.bot) ? e.bot : Array.from(globalThis.Bot?.uin || [], id => Bot[id]).find(isICQQ)
    if (!bot) {
      await e.reply("当前没有可用的 ICQQ 账号查询资料", true)
      return true
    }

    const profile = await queryQQSummary(bot, target)
    if (!profile) {
      await e.reply("查询失败：ICQQ 未返回该账号的公开资料", true)
      return true
    }

    const rows = [
      ["QQ", profile.target],
      ["昵称", profile.nickname],
      ["状态", profile.status],
      ["注册时间", profile.registrationTime],
      ["注册时长", profile.registrationElapsed],
      ["账号安全度", "暂无可验证数据"]
    ]
    if (officialRoute(e)) {
      const content = [
        `![QQ头像 #144px #144px](${profile.avatar})`,
        "",
        "## QQ 资料查询",
        "",
        "| 项目 | 内容 |",
        "| --- | --- |",
        ...rows.map(([key, value]) => `| ${key} | ${escapeCell(value)} |`)
      ].join("\n")
      try {
        if (await e.reply({ type: "markdown", data: { content } }, true) !== false) return true
      } catch (error) {
        logger.warn(`[JiuLi-Plugin] QQ 资料 Markdown 发送失败：${error.message}`)
      }
    }

    await e.reply([
      segment.image(profile.avatar),
      "\nQQ 资料查询\n" + rows.map(([key, value]) => `${key}：${value}`).join("\n")
    ], true)
    return true
  }
}
