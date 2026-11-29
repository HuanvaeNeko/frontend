import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useAuthStore } from '@/features/auth/store/authStore'
import HeroActions from '../HeroActions'

/**
 * 首屏两个 CTA 必须是真正的链接：SSR 出来就带 href，hydration 之前点击也能整页跳转
 * （原来是 <button onClick>，hydration 前点了没反应）。钉死三条：
 * - 「立即体验」默认 href = /app/login（SSR、未 rehydrate、未登录三种状态都一样）；
 * - auth store 已 rehydrate 且已登录 → href 换成 /app/chat，只换 href，文案/装饰文字不变；
 * - 「下载客户端」→ /downloads。
 */

const mountHeroActions = () => {
  const router = createMemoryRouter(
    [
      { path: '/', element: <HeroActions /> },
      { path: '/app/login', element: <div>登录页</div> },
      { path: '/app/chat', element: <div>聊天页</div> },
      { path: '/downloads', element: <div>下载页</div> },
    ],
    { initialEntries: ['/'] },
  )
  return render(<RouterProvider router={router} />)
}

const openAppLink = () => screen.getByRole('link', { name: /立即体验/ })
const downloadLink = () => screen.getByRole('link', { name: /下载客户端/ })

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('HeroActions', () => {
  it('两个 CTA 都是 <a>：默认指向登录页 / 下载页，装饰文字保留，页面上没有 button', () => {
    mountHeroActions()
    expect(openAppLink()).toHaveAttribute('href', '/app/login')
    expect(downloadLink()).toHaveAttribute('href', '/downloads')
    expect(screen.getByText('RESPONSE FIELD ACTIVE')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('auth store 尚未 rehydrate（SSR 首帧的状态）时，即使内存里已登录也指向登录页', () => {
    vi.spyOn(useAuthStore.persist, 'hasHydrated').mockReturnValue(false)
    vi.spyOn(useAuthStore.persist, 'onFinishHydration').mockReturnValue(() => {})
    useAuthStore.setState({ isAuthenticated: true })
    mountHeroActions()
    expect(openAppLink()).toHaveAttribute('href', '/app/login')
  })

  it('已 rehydrate 且已登录 → 「立即体验」的 href 换成 /app/chat，下载链接不变', () => {
    vi.spyOn(useAuthStore.persist, 'hasHydrated').mockReturnValue(true)
    useAuthStore.setState({ isAuthenticated: true })
    mountHeroActions()
    expect(openAppLink()).toHaveAttribute('href', '/app/chat')
    expect(downloadLink()).toHaveAttribute('href', '/downloads')
    expect(screen.getByText('RESPONSE FIELD ACTIVE')).toBeInTheDocument()
  })

  it('已 rehydrate 但未登录 → 仍是登录页', () => {
    vi.spyOn(useAuthStore.persist, 'hasHydrated').mockReturnValue(true)
    mountHeroActions()
    expect(openAppLink()).toHaveAttribute('href', '/app/login')
  })

  it('hydration 之后点击「立即体验」走客户端路由到 /app/login', async () => {
    mountHeroActions()
    fireEvent.click(openAppLink())
    await waitFor(() => expect(screen.getByText('登录页')).toBeInTheDocument())
  })
})
