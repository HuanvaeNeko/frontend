import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useAuthStore } from '@/features/auth/store/authStore'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import SimpleLoading from '../SimpleLoading'

/**
 * 系统级界面（system.* 以及它们复用的 shell.list.loading / home.more / common.close）
 * 在英文界面下说英文。这几个组件原来把中文直接写在 JSX 里，英文界面照样是「加载中...」「重试」。
 *
 * t 按 en-US 字典真查（translateIn），不是回显 key：断言的是用户真正看到的那句英文；
 * 再加一道「容器里一个汉字都没有」，漏改的中文、或英文缺 key 回落成中文，都会在这里红。
 */
vi.mock('@/i18n/I18nProvider', async () => {
  const { translateIn } = await import('@/i18n/translate')
  return {
    useI18n: () => ({
      locale: 'en-US',
      t: (key: string, params?: Record<string, string | number>) => translateIn('en-US', key, params),
    }),
  }
})

const CJK = /[一-鿿]/

const noChinese = (container: HTMLElement) => {
  expect(container.textContent ?? '').not.toMatch(CJK)
  for (const el of container.querySelectorAll('[aria-label]')) {
    expect(el.getAttribute('aria-label') ?? '').not.toMatch(CJK)
  }
}

describe('系统级界面在英文界面下说英文', () => {
  it('SimpleLoading', () => {
    const { container } = render(<SimpleLoading />)
    expect(screen.getByText('Loading...')).toBeInTheDocument()
    noChinese(container)
  })
})

describe('ProtectedRoute 的重试界面在英文界面下说英文', () => {
  const realRestoreSession = useAuthStore.getState().restoreSession

  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    useAuthStore.setState({ restoreSession: realRestoreSession, error: null, isRestoring: false })
  })

  it('「重试」按钮是 Retry', () => {
    const restoreSession = vi.fn().mockResolvedValue(undefined)
    useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: 'Service unavailable', restoreSession })
    const router = createMemoryRouter(
      [{ path: '/app/chat', element: <ProtectedRoute><div>protected</div></ProtectedRoute> }],
      { initialEntries: ['/app/chat'] },
    )
    const { container } = render(<RouterProvider router={router} />)

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    // 挂载时问过一次，点重试再问一次
    expect(restoreSession).toHaveBeenCalledTimes(2)
    noChinese(container)
  })
})
