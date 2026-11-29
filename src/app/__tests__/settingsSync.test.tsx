import { act, render } from '@testing-library/react'
import Cookies from 'js-cookie'
import { beforeEach, describe, expect, it } from 'vitest'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { APP_LANGUAGE_COOKIE } from '@/i18n/serverLocale'
import { SettingsSync } from '../root'

/**
 * 语言 → `app-language` cookie：根 loader 在 SSR 时只看这个 cookie。显式选了语言就写，
 * 回到 auto 就删（否则下一次 SSR 还会按旧的显式选择渲染，水合后又切回浏览器语言）。
 * cookie 属性与 app-theme 一致：一年、SameSite Lax、path /。
 */
function readCookie() {
  const m = document.cookie.match(new RegExp(`(?:^|; )${APP_LANGUAGE_COOKIE}=([^;]*)`))
  return m ? decodeURIComponent(m[1]) : null
}

beforeEach(() => {
  localStorage.clear()
  Cookies.remove(APP_LANGUAGE_COOKIE, { path: '/' })
  useSettingsStore.getState().resetSettings()
})

describe('SettingsSync —— 语言偏好写进 app-language cookie', () => {
  it('显式选 en-US：写 cookie，<html lang> 同步', () => {
    useSettingsStore.setState({ language: 'en-US' })
    render(<SettingsSync />)
    expect(readCookie()).toBe('en-US')
    expect(document.documentElement.lang).toBe('en-US')
  })

  it('显式选 zh-CN：cookie 写成 zh-CN', () => {
    useSettingsStore.setState({ language: 'zh-CN' })
    render(<SettingsSync />)
    expect(readCookie()).toBe('zh-CN')
    expect(document.documentElement.lang).toBe('zh-CN')
  })

  it('从显式选择切回 auto：删掉 cookie，lang 跟随浏览器', () => {
    Cookies.set(APP_LANGUAGE_COOKIE, 'en-US', { path: '/' })
    useSettingsStore.setState({ language: 'auto' })
    render(<SettingsSync />)
    expect(readCookie()).toBeNull()
    expect(document.documentElement.lang).toBe(navigator.language)
  })

  it('运行中切换也会跟着写 / 删', () => {
    render(<SettingsSync />)
    act(() => useSettingsStore.setState({ language: 'en-US' }))
    expect(readCookie()).toBe('en-US')
    act(() => useSettingsStore.setState({ language: 'auto' }))
    expect(readCookie()).toBeNull()
  })
})
