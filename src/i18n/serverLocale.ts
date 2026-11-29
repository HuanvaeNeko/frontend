import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type AppLocale } from './messages'

/**
 * SSR 用的语言解析：只看 `app-language` cookie，不做 Accept-Language 协商。
 *
 * 为什么是 cookie 而不是 Accept-Language：首页 HTML 要在 Cloudflare 边缘按 URL 缓存，
 * 一个 URL 只有一份缓存，按请求头协商出来的变体会被缓存抹平；而 cookie 是用户自己
 * 在设置里选的显式偏好（SettingsSync 写入），对同一个用户稳定。
 *
 * 这个模块必须能在服务端（node）里跑：不碰 document、不依赖 js-cookie。
 */

export const APP_LANGUAGE_COOKIE = 'app-language'

/** 解析 `Cookie:` 请求头。与 RFC 6265 的差别只在于够用：不处理引号、不区分大小写的名字等边角 */
export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const pair of header.split(';')) {
    const index = pair.indexOf('=')
    if (index === -1) continue
    const name = pair.slice(0, index).trim()
    if (!name || name in out) continue
    const raw = pair.slice(index + 1).trim()
    try {
      out[name] = decodeURIComponent(raw)
    } catch {
      out[name] = raw
    }
  }
  return out
}

/**
 * cookie 里是哪个语言就返回哪个；没 cookie、或者值不是我们支持的两种之一（被手改过、
 * 旧版本写的别的格式）就回退到默认中文。这里刻意不复用 `normalizeLocale` 的「按前缀猜」：
 * 一个写坏的 cookie 不该把整页 SSR 成英文。
 */
export function localeFromCookieHeader(header: string | null | undefined): AppLocale {
  const value = parseCookieHeader(header)[APP_LANGUAGE_COOKIE]
  if (value && (SUPPORTED_LOCALES as string[]).includes(value)) return value as AppLocale
  return DEFAULT_LOCALE
}
