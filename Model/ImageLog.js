import { open } from "node:fs/promises";

/** 解析可选行数和关键词，每次请求独立；最多输出 1000 行。 */
export function parseLogCommand(message) {
  const match = /^#(运行|错误)?图片日志\s*(\d+)?\s*([\s\S]*)$/.exec(message);
  if (!match) return null;
  return {
    isError: match[1] === "错误",
    limit: match[2] ? Math.min(1000, Math.max(1, Number(match[2]))) : 100,
    keyword: match[3].trim()
  };
}

function cleanLine(line) {
  return line.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/\r/g, "");
}

export function selectLogLines(raw, { limit, keyword }) {
  return raw.split("\n").map(cleanLine)
    .filter(line => line && (!keyword || line.includes(keyword)))
    .slice(-limit);
}

/** 从文件末尾按块读，凑齐匹配行就停。按换行字节切分，整行解码以保留跨块的中文。 */
export async function readLogLines(file, { limit, keyword }) {
  const handle = await open(file, "r");
  try {
    let position = (await handle.stat()).size;
    const lines = [];
    const fragments = [];
    function collect(bytes) {
      if (fragments.length) {
        fragments.push(bytes);
        bytes = Buffer.concat(fragments.reverse());
        fragments.length = 0;
      }
      const line = cleanLine(bytes.toString("utf8"));
      if (line && (!keyword || line.includes(keyword))) lines.push(line);
    }

    while (position > 0 && lines.length < limit) {
      const size = Math.min(position, 64 * 1024);
      position -= size;
      const chunk = Buffer.allocUnsafe(size);
      let end = 0;
      while (end < size) {
        const { bytesRead } = await handle.read(chunk, end, size - end, position + end);
        if (!bytesRead) break;
        end += bytesRead;
      }
      // 文件在读取期间被截短，不与旧内容拼接。
      if (end < size) fragments.length = 0;
      while (end > 0 && lines.length < limit) {
        const newline = chunk.lastIndexOf(10, end - 1);
        if (newline < 0) break;
        collect(chunk.subarray(newline + 1, end));
        end = newline;
      }
      if (end) fragments.push(chunk.subarray(0, end));
    }
    if (fragments.length && lines.length < limit) collect(Buffer.alloc(0));
    return lines.reverse();
  } finally {
    await handle.close();
  }
}
