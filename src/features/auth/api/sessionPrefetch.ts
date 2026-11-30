/**
 * 把「我登录了吗」这一问从「水合之后」提前到「HTML 解析到末尾」。
 *
 * 启动路径上最贵的一步是串行的：先下载并执行入口脚本 → React 水合 → App 的 effect 调
 * `restoreSession()` → 这时才发出 `/api/session` → 回来之后受保护的外壳才开始挂载、再发
 * 列表接口。会话接口只依赖 cookie，根本不需要等 JS：root.tsx 在 `</body>` 前放一段内联
 * 脚本先把请求发出去，结果挂在全局槽位里；`restoreSession()` 走这里的 `fetchSessionResponse()`，
 * 槽位里有就复用那一次请求，没有（老页面、bfcache 恢复、脚本被拦）就跟以前一样自己发。
 *
 * 语义完全不变：拿到的仍是那个 `Response`，401 / 502 / 网络失败的分支都在调用方。
 */

/** 槽位名。内联脚本和这里是全仓唯一知道它的两个地方。 */
const SLOT = '__hvSessionPrefetch'

/** 预取最多复用这么久；再久（比如 bfcache 恢复的页面）就重新问一次。 */
const MAX_AGE_MS = 15_000

interface SessionPrefetch {
  time: number
  promise: Promise<Response>
}

function takeSlot(): SessionPrefetch | undefined {
  const holder = globalThis as Record<string, unknown>
  const slot = holder[SLOT] as SessionPrefetch | undefined
  if (!slot) return undefined
  // 只用一次：之后的 restoreSession（重连后复查、手动重试）必须真的再问一遍
  delete holder[SLOT]
  return slot
}

function requestSession(): Promise<Response> {
  return fetch('/api/session', { credentials: 'same-origin' })
}

/** `restoreSession()` 用它代替直接 `fetch('/api/session')`。 */
export function fetchSessionResponse(): Promise<Response> {
  const slot = takeSlot()
  if (!slot) return requestSession()
  if (Date.now() - slot.time > MAX_AGE_MS) return requestSession()
  return slot.promise
}

/**
 * 放在 HTML 末尾的内联脚本。内容是本文件里的静态字面量，不含任何用户输入。
 * 请求失败（离线、被拦）时槽位里是一个 rejected promise，调用方的 catch 会照常处理。
 */
export const sessionPrefetchScript = `;(function(){try{var g=window;g.${SLOT}={time:Date.now(),promise:fetch('/api/session',{credentials:'same-origin'})}}catch(e){}})()`
