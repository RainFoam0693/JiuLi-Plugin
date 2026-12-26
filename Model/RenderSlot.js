// 宿主按 saveId 写 HTML。最多同时打开三个截图页，后续任务按到达顺序复用文件。
const available = [2, 1, 0]
const waiting = []

export async function withRenderSlot(render) {
  const slot = available.pop() ?? await new Promise(resolve => waiting.push(resolve))
  try {
    return await render(`card-${slot}`)
  } finally {
    const next = waiting.shift()
    if (next) next(slot)
    else available.push(slot)
  }
}
