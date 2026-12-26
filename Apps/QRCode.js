import QR from "qrcode"

export class QRCode extends plugin {
  constructor() {
    super({
      name: "二维码生成",
      dsc: "二维码生成",
      event: "message",
      priority: 10,
      rule: [
        {
          reg: "^二维码.+",
          fnc: "QRCode"
        }
      ]
    })
  }

  async QRCode() {
    const msg = this.e.msg.slice("二维码".length).trim()
    if (!msg) return this.reply("请在二维码后输入需要生成的内容", true)
    let image
    try {
      image = await QR.toBuffer(msg)
    } catch (error) {
      logger.warn(`[二维码生成] ${error.message}`)
      return this.reply("二维码生成失败，请缩短内容后重试", true)
    }
    return this.reply(segment.image(image), true)
  }
}
