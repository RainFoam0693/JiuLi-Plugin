// 宿主将 HTML 写入 saveId 对应的文件。并发时隔离，完成后复用文件名。
const active = new Set()

export async function withRenderSlot(render) {
  let slot = 0
  while (active.has(slot)) slot++
  active.add(slot)
  try {
    return await render(`card-${slot}`)
  } finally {
    active.delete(slot)
  }
}
