import fs from "node:fs/promises"
import { downloadPath, saveDownload, sendFile } from "../Model/FileTransfer.js"
import FileM from "../Model/file.js"

let transferRunning = false

export class File extends plugin {
  constructor() {
    super({
      name: "文件操作",
      dsc: "文件操作",
      event: "message",
      priority: -Infinity,
      rule: [
        {
          reg: "^文件查看",
          fnc: "List"
        },
        {
          reg: "^文件上传",
          fnc: "Upload"
        },
        {
          reg: "^文件下载",
          fnc: "DownloadDetect"
        }
      ]
    })
  }

  conKey(isGroup = false) {
    const key = super.conKey(isGroup)
    return isGroup ? key : JSON.stringify([key, String(this.e.group_id ?? "")])
  }

  async List(e) {
    if (!this.e.isMaster) return false

    this.finish("List")
    let filePath = this.e.msg.replace("文件查看", "").trim()
    if (!filePath) {
      this.setContext("List")
      await this.reply("请发送路径", true)
      return true
    }

    filePath = await new FileM(this).choose(filePath, "isDirectory")
    if (!filePath) {
      await this.reply("路径不存在", true)
      return true
    }

    try {
      return this.reply((await fs.readdir(filePath)).join("\n") || "目录为空", true)
    } catch (error) {
      return this.reply(`读取目录失败：${error.message}`, true)
    }
  }

  async Upload(e) {
    if (!this.e.isMaster) return false
    this.finish("Upload")
    let filePath = this.e.msg.replace("文件上传", "").trim()
    if (!filePath) {
      this.setContext("Upload")
      await this.reply("请发送文件路径", true)
      return true
    }

    filePath = await new FileM(this).choose(filePath)
    if (!filePath) {
      await this.reply("文件不存在", true)
      return true
    }

    if (transferRunning) {
      await this.reply("有正在执行的文件任务，请稍等……", true)
      return false
    }

    transferRunning = true
    try {
      await this.reply("开始上传文件，请稍等……", true)
      const result = await sendFile(this.e, filePath)
      if (result === false) throw new Error("适配器未能上传文件")
      let fileUrl
      try {
        const target = this.e.isGroup ? this.e.group : this.e.friend
        const fid = result?.fid ?? result
        if (fid) fileUrl = await target?.getFileUrl?.(fid)
      } catch (error) {
        logger.warn(`[文件上传] 已发送，获取链接失败：${error.message}`)
      }
      return this.reply(fileUrl ? `文件上传完成：${fileUrl}` : "文件上传完成", true)
    } catch (error) {
      logger.error("[文件上传] 上传失败", error)
      return this.reply(`文件上传错误：${error.message}`, true)
    } finally {
      transferRunning = false
    }
  }

  async DownloadDetect(e) {
    if (!this.e.isMaster) return false
    this.setContext("Download")
    await this.reply("请发送文件", true)
  }

  async Download() {
    const { file, group, friend, isMaster } = this.e
    if (!isMaster || !file) return false
    const request = this.getContext("Download")
    if (!request) return false
    if (transferRunning) return this.reply("有正在执行的文件任务，请稍等后重发文件", true)

    this.finish("Download")
    transferRunning = true
    try {
      const target = downloadPath(request.msg.replace(/^文件下载/, "").trim(), file.name)
      const url = file.url || await (group || friend)?.getFileUrl?.(file.fid)
      if (!url) return this.reply("文件链接获取失败", true)
      await this.reply(`开始下载文件，请稍等……\n保存路径：${target}`, true)
      await saveDownload(url, target)
      return this.reply("文件下载完成", true)
    } catch (error) {
      logger.error("[文件下载] 下载失败", error)
      return this.reply(`文件下载错误：${error.message}`, true)
    } finally {
      transferRunning = false
    }
  }
}
