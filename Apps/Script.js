import { renderCodeOutput } from "../Model/CodeOutput.js";
import puppeteer from "../../../lib/puppeteer/puppeteer.js";
import { getBaiduLatency } from "../Model/latency.js";

const path = `${process.env.HOME}/../`;
const cmdPath = `${path}Main.sh`;
const errorTips = "请使用脚本安装，再使用此功能\n请参阅 JiuLi-Plugin 的 README.md";

export class Script extends plugin {
  constructor() {
    super({
      name: "脚本执行",
      dsc: "脚本执行",
      event: "message",
      priority: -Infinity,
      rule: [
        {
          reg: "^脚本执行.+",
          fnc: "Script"
        }
      ]
    });
  }

  async execTask(e, cmd) {
    const ret = await Bot.exec(cmd);
    const latency = ret.stdout || ret.stderr ? getBaiduLatency() : undefined;

    if (ret.stdout) {
      const img = await renderCodeOutput(puppeteer, e.msg, ret.stdout.trim(), { latency });
      await this.reply(img, true);
    }

    if (ret.stderr) {
      const img = await renderCodeOutput(puppeteer, e.msg, ret.stderr.trim(), { latency });
      await this.reply(["标准错误输出：", img], true);
    }

    if (ret.error) {
      logger.error(`脚本执行错误：${logger.red(ret.error)}`);
      await this.reply(`脚本执行错误：${ret.error}`, true);
      await this.reply(errorTips);
    }
  }

  async Script(e) {
    if (!this.e.isMaster) return false;

    const msg = this.e.msg.replace("脚本执行", "").trim();
    const cmd = `bash "${cmdPath}" cmd "${msg}"`;
    await this.execTask(e, cmd);
  }
}
