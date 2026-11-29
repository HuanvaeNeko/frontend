import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { I18nProvider } from '@/i18n/I18nProvider'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import DownloadCenter from '../DownloadCenter'

// 面板背后的 p5 画布和 GSAP 滚动进度各有自己的测试；这里只验证链接，统统替换成空实现
vi.mock('../constellation/ConstellationCanvas', () => ({ default: () => null }))
vi.mock('gsap', () => ({ default: { to: vi.fn(() => ({ kill: vi.fn(), scrollTrigger: { kill: vi.fn() } })), registerPlugin: vi.fn() } }))
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }))

/**
 * 下载区两个按钮和 hero CTA 同一口径：真正的 <a>，默认指向下载页 / 登录页，
 * 已登录且 auth store 已 rehydrate 时「立即体验」换成 /app/chat。
 */

const mountDownloadCenter = () => {
  const router = createMemoryRouter(
    [
      { path: '/', element: <DownloadCenter /> },
      { path: '/app/login', element: <div>登录页</div> },
      { path: '/app/chat', element: <div>聊天页</div> },
      { path: '/downloads', element: <div>下载页</div> },
    ],
    { initialEntries: ['/'] },
  )
  return render(
    <I18nProvider>
      <RouterProvider router={router} />
    </I18nProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null })
  // 显式选中文，别让 Provider 在挂载后按 navigator.language（happy-dom 是英文）切语言
  useSettingsStore.setState({ language: 'zh-CN' })
  vi.spyOn(useAuthStore.persist, 'hasHydrated').mockReturnValue(true)
})

describe('DownloadCenter', () => {
  it('两个按钮都是链接：下载 → /downloads，立即体验 → /app/login', () => {
    mountDownloadCenter()
    expect(screen.getByRole('link', { name: /下载客户端/ })).toHaveAttribute('href', '/downloads')
    expect(screen.getByRole('link', { name: /立即体验/ })).toHaveAttribute('href', '/app/login')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('已登录 → 「立即体验」指向 /app/chat', () => {
    useAuthStore.setState({ isAuthenticated: true })
    mountDownloadCenter()
    expect(screen.getByRole('link', { name: /立即体验/ })).toHaveAttribute('href', '/app/chat')
  })
})
