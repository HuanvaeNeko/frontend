import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { domAnimation, LazyMotion } from 'motion/react'
import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import { useAuthStore } from '@/features/auth/store/authStore'
import { I18nProvider } from '@/i18n/I18nProvider'
import { messages } from '@/i18n/messages'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import LandingNav from '../LandingNav'

/**
 * 导航的链接在桌面和手机上都是同一组（手机装在 sheet 里）：
 * - 页内锚点是普通 <a href="#…">，更新日志是外链（新标签页），登录 / 打开网页版走路由；
 * - 「打开网页版」看登录态：没 rehydrate 或没登录 → 登录页，已登录 → /app/chat；
 * - 手机宽度下菜单按钮能打开 sheet，关闭按钮和 Escape 都能收起。
 * stubViewport 会让 prefers-reduced-motion 命中，所以 Motion 的过渡时长为 0，sheet 的退出立刻完成。
 */

const CHANGELOG = 'https://github.com/huanwei520/Huanvae-Chat-App/releases/tag/v1.1.55'
const zh = messages['zh-CN'].landing.nav

function mountNav(width = 1440) {
  stubViewport(width)
  return render(
    <MemoryRouter>
      <LazyMotion features={domAnimation} strict>
        <I18nProvider initialLocale="zh-CN">
          <LandingNav changelogHref={CHANGELOG} />
        </I18nProvider>
      </LazyMotion>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
  useSettingsStore.setState({ theme: 'auto', language: 'zh-CN', animationsEnabled: true })
  useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null })
  vi.spyOn(useAuthStore.persist, 'hasHydrated').mockReturnValue(true)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('LandingNav 链接', () => {
  it('桌面：页内锚点、更新日志外链、登录、打开网页版（未登录 → 登录页）', () => {
    mountNav(1440)
    expect(screen.getByRole('link', { name: zh.features })).toHaveAttribute('href', '#features')
    expect(screen.getByRole('link', { name: zh.download })).toHaveAttribute('href', '#download')
    const changelog = screen.getByRole('link', { name: zh.changelog })
    expect(changelog).toHaveAttribute('href', CHANGELOG)
    expect(changelog).toHaveAttribute('target', '_blank')
    expect(changelog).toHaveAttribute('rel', 'noreferrer')
    expect(screen.getByRole('link', { name: zh.login })).toHaveAttribute('href', '/app/login')
    expect(screen.getByRole('link', { name: zh.openApp })).toHaveAttribute('href', '/app/login')
    expect(screen.getByRole('link', { name: /Huanvae Chat/ })).toHaveAttribute('href', '#top')
  })

  it('auth store 还没 rehydrate（SSR 首帧）：即使内存里已登录也指向登录页', () => {
    vi.spyOn(useAuthStore.persist, 'hasHydrated').mockReturnValue(false)
    vi.spyOn(useAuthStore.persist, 'onFinishHydration').mockReturnValue(() => {})
    useAuthStore.setState({ isAuthenticated: true })
    mountNav(1440)
    expect(screen.getByRole('link', { name: zh.openApp })).toHaveAttribute('href', '/app/login')
  })

  it('已登录且已 rehydrate → 打开网页版指向 /app/chat，登录链接不变', () => {
    useAuthStore.setState({ isAuthenticated: true })
    mountNav(1440)
    expect(screen.getByRole('link', { name: zh.openApp })).toHaveAttribute('href', '/app/chat')
    expect(screen.getByRole('link', { name: zh.login })).toHaveAttribute('href', '/app/login')
  })
})

describe('LandingNav 手机菜单', () => {
  it('菜单按钮打开玻璃 sheet，里面是同一组链接 + 登录 / 打开网页版', () => {
    mountNav(390)
    const menuButton = screen.getByRole('button', { name: zh.menu })
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(menuButton)
    const sheet = screen.getByRole('dialog', { name: zh.menu })
    expect(menuButton).toHaveAttribute('aria-expanded', 'true')
    const links = Array.from(sheet.querySelectorAll('a')).map((a) => [a.textContent, a.getAttribute('href')])
    expect(links).toEqual(
      expect.arrayContaining([
        [zh.features, '#features'],
        [zh.download, '#download'],
        [zh.changelog, CHANGELOG],
        [zh.login, '/app/login'],
        [zh.openApp, '/app/login'],
      ]),
    )
    // sheet 里的语言 / 主题控件也在
    expect(sheet.querySelectorAll('button[aria-pressed]').length).toBe(3)
    expect(sheet.querySelector('select')).not.toBeNull()
  })

  it('关闭按钮收起 sheet', async () => {
    mountNav(390)
    fireEvent.click(screen.getByRole('button', { name: zh.menu }))
    fireEvent.click(screen.getByRole('button', { name: zh.close }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: zh.menu })).toHaveAttribute('aria-expanded', 'false')
  })

  it('Escape 收起 sheet', async () => {
    mountNav(390)
    fireEvent.click(screen.getByRole('button', { name: zh.menu }))
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
