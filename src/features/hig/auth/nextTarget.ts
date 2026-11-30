import { UI_ROUTES } from '../framework/routes'

/** 登录/注册页自身：`next` 指回这里会形成「已登录 → 跳登录页 → 已登录 → …」的死循环。 */
const AUTH_ROUTE_PREFIXES = ['/app/login', '/app/register'] as const

/**
 * 登录页的 `?next=` 白名单。
 *
 * 只认 `/app/` 开头的站内路径，其余（`//host`、`/\host`、带控制字符、指向登录页自身）
 * 一律回退到 `/app/chat`——登录不该把人送去站外，`/`、`/downloads` 这类页面自己有入口。
 */
export function uiNextTarget(next: string | null | undefined): string {
  if (!next || next.length > 2048) return UI_ROUTES.chat
  if (!next.startsWith('/app/')) return UI_ROUTES.chat
  if (AUTH_ROUTE_PREFIXES.some((prefix) => next.startsWith(prefix))) return UI_ROUTES.chat
  for (const ch of next) {
    const code = ch.charCodeAt(0)
    // 控制字符 / 反斜杠：`new URL('/\host')` 会被浏览器解析成跨源地址
    if (code < 0x20 || code === 0x7f || ch === '\\') return UI_ROUTES.chat
  }
  return next
}
