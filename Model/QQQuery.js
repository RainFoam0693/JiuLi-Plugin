const pending = new WeakMap()

export class QQQueryTimeout extends Error {
  constructor() {
    super("QQ 查询超时，请稍后重试")
  }
}

// 部分适配器不支持 AbortSignal。只限制等待时间，迟到的结果不会再发送。
export async function waitForQQ(promise, timeout) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new QQQueryTimeout()), timeout) })
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** 只合并同一机器人账号上正在进行的同类查询，结果和失败都不长期缓存。 */
export function queryOnce(bot, key, request) {
  let queries = pending.get(bot)
  if (!queries) {
    queries = new Map()
    pending.set(bot, queries)
  }
  if (!queries.has(key)) {
    const query = waitForQQ(Promise.resolve().then(request), 12000)
      .finally(() => queries.delete(key))
    queries.set(key, query)
  }
  return queries.get(key)
}
