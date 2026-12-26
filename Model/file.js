export default class FilePicker {
  constructor(plugin) {
    this.plugin = plugin
  }

  async choose(pattern, type = "isFile") {
    const matches = await Bot.glob(pattern, { type })
    const files = []
    // 分批检查匹配项，保留选择列表顺序并限制同时打开的文件数。
    for (let i = 0; i < matches.length; i += 16) {
      const batch = matches.slice(i, i + 16)
      const valid = await Promise.all(batch.map(async file => {
        if (!type) return true
        try {
          return (await Bot.fsStat(file))?.[type]?.()
        } catch {
          return false
        }
      }))
      files.push(...batch.filter((_, index) => valid[index]))
    }
    if (files.length < 2) return files[0]

    const list = files.map((file, i) => `${i + 1}. ${file}`).join("\n")
    await this.plugin.reply(`检测到${files.length}个文件，请选择\n${list}`, true, { recallMsg: 10 })
    const response = await this.plugin.awaitContext()
    const msg = response?.msg?.trim()
    if (!msg) return false
    if (/^\d+$/.test(msg) && files[Number(msg) - 1]) return files[Number(msg) - 1]
    return files.includes(msg) ? msg : false
  }
}
