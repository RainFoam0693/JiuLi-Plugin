/** 验证请求最多保留一分钟。取出即清除，未提交的请求也会自动释放。 */
export class VerificationStore {
  #pending = new Map()

  set(key, value) {
    this.take(key)
    const expires = Date.now() + 60000
    const timer = setTimeout(() => this.#pending.delete(key), 60000)
    timer.unref?.()
    this.#pending.set(key, { value, expires, timer })
  }

  take(key) {
    const item = this.#pending.get(key)
    if (!item) return
    this.#pending.delete(key)
    clearTimeout(item.timer)
    if (Date.now() < item.expires) return item.value
  }
}
