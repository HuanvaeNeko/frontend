import { describe, expect, it } from 'vitest'
import { APP_LANGUAGE_COOKIE, localeFromCookieHeader, parseCookieHeader } from '../serverLocale'

describe('serverLocale —— SSR 只按 app-language cookie 定语言', () => {
  it('解析 Cookie 头：空值、多个 cookie、URL 编码的值、同名取第一个、无 = 的片段跳过', () => {
    expect(parseCookieHeader(null)).toEqual({})
    expect(parseCookieHeader('')).toEqual({})
    expect(parseCookieHeader('a=1; b = hello%20world ;c; =x; a=2')).toEqual({ a: '1', b: 'hello world' })
    expect(parseCookieHeader('bad=%E4%BD')).toEqual({ bad: '%E4%BD' })
  })

  it('cookie 是 zh-CN / en-US 之一就原样返回', () => {
    expect(localeFromCookieHeader(`${APP_LANGUAGE_COOKIE}=en-US`)).toBe('en-US')
    expect(localeFromCookieHeader(`session=abc; ${APP_LANGUAGE_COOKIE}=zh-CN; other=1`)).toBe('zh-CN')
  })

  it('没 cookie、或值不受支持（手改过 / 旧格式）→ 默认中文，不按前缀猜', () => {
    expect(localeFromCookieHeader(null)).toBe('zh-CN')
    expect(localeFromCookieHeader('app-theme=dark')).toBe('zh-CN')
    expect(localeFromCookieHeader(`${APP_LANGUAGE_COOKIE}=en`)).toBe('zh-CN')
    expect(localeFromCookieHeader(`${APP_LANGUAGE_COOKIE}=zh`)).toBe('zh-CN')
    expect(localeFromCookieHeader(`${APP_LANGUAGE_COOKIE}=fr-FR`)).toBe('zh-CN')
  })
})
