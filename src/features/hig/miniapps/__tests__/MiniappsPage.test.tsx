import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type MiniAppSummary, miniappsApi } from '@/features/miniapps/api/miniapps'
import { oauthApi } from '@/features/oauth/api/oauth'
import MiniappsPage from '../MiniappsPage'

/**
 * 不 mock `@/i18n/I18nProvider` 的话，`useI18n()` 在没有 `<I18nProvider>` 包裹时
 * 落到 context 默认值 `t: (key) => key`——恒等 mock 会让下面断言字面中文落空。
 * 对真实 zhCN 字典做路径查找，与 src/app/routes/shell/__tests__/miniapps.test.tsx 同一个写法。
 */
vi.mock('@/i18n/I18nProvider', async () => {
  const { messages } = await import('@/i18n/messages')
  const t = (key: string) => {
    const value = key.split('.').reduce<unknown>((acc, segment) => {
      if (!acc || typeof acc !== 'object') return undefined
      return (acc as Record<string, unknown>)[segment]
    }, messages['zh-CN'] as unknown)
    return typeof value === 'string' ? value : key
  }
  return { useI18n: () => ({ locale: 'zh-CN', t }) }
})

/**
 * /app/miniapps（HIG 版，src/features/hig/miniapps/MiniappsPage.tsx）：从
 * src/app/routes/shell/__tests__/miniapps.test.tsx 移植。分段控件是 role="radiogroup" / role="radio"
 * （aria-checked），不再是旧版的 role="tab"（aria-selected）；分段由 `?tab=` 决定，切换走 router.replace。
 * OAuth 客户端分段的用例在同目录 OAuthClientsTab.test.tsx。
 */
const mount = (path = '/app/miniapps') => {
  const router = createMemoryRouter([{ path: '/app/miniapps', element: <MiniappsPage /> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const app = (overrides: Partial<MiniAppSummary>): MiniAppSummary => ({
  miniapp_id: 'weather',
  name: 'weather',
  display_name: '天气',
  description: '看看今天的天气',
  icon_url: null,
  access_url: '/apps/weather',
  status: 'active',
  ...overrides,
})

describe('/app/miniapps（HIG 版）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('默认显示我的小程序；切到「OAuth 客户端」才拉客户端列表（地址栏同步 ?tab=oauth）', async () => {
    vi.spyOn(miniappsApi, 'listMy').mockResolvedValue([])
    const clients = vi.spyOn(oauthApi, 'listClients').mockResolvedValue([])
    const router = mount()
    expect(await screen.findByText('还没有小程序')).toBeInTheDocument()
    expect(screen.getByTestId('miniapps-empty')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '新建客户端' })).toBeNull()
    expect(clients).not.toHaveBeenCalled()
    expect(screen.getByRole('radio', { name: '我的小程序' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('radio', { name: 'OAuth 客户端' }))
    expect(await screen.findByText('还没有 OAuth 客户端')).toBeInTheDocument()
    expect(clients).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('radio', { name: 'OAuth 客户端' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: '我的小程序' })).toHaveAttribute('aria-checked', 'false')
    expect(router.state.location.search).toBe('?tab=oauth')
    // 入口按钮只在 OAuth 分段出现
    expect(screen.getByRole('button', { name: '新建客户端' })).toBeInTheDocument()

    // 切回小程序：tab 参数被删掉（默认分段不带参数），小程序列表重新拉取
    fireEvent.click(screen.getByRole('radio', { name: '我的小程序' }))
    expect(await screen.findByText('还没有小程序')).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
    expect(screen.queryByRole('button', { name: '新建客户端' })).toBeNull()
  })

  // 安全不变量（任务规则）：「打开」只对同源 http(s) 的 access_url 渲染——站外地址 / javascript: 一律只列不链
  it('列出小程序：名称、描述；「打开」只给同源 access_url，站外 / javascript: 地址只列不链', async () => {
    vi.spyOn(miniappsApi, 'listMy').mockResolvedValue([
      app({ miniapp_id: 'weather', display_name: '天气', access_url: '/apps/weather' }),
      app({ miniapp_id: 'evil', display_name: '站外', description: '', access_url: 'https://evil.example/app' }),
      app({ miniapp_id: 'js', display_name: '脚本', access_url: 'javascript:alert(1)' }),
    ])
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    mount()
    const weather = await screen.findByTestId('miniapp-row-weather')
    expect(weather).toHaveTextContent('天气')
    expect(weather).toHaveTextContent('看看今天的天气')
    expect(screen.getByRole('heading', { name: '小程序' })).toBeInTheDocument()

    expect(within(weather).getByRole('button', { name: '打开' })).toBeInTheDocument()
    expect(screen.getByTestId('miniapp-row-evil')).toHaveTextContent('站外')
    expect(screen.getByTestId('miniapp-row-js')).toHaveTextContent('脚本')
    expect(within(screen.getByTestId('miniapp-row-evil')).queryByRole('button')).toBeNull()
    expect(within(screen.getByTestId('miniapp-row-js')).queryByRole('button')).toBeNull()

    fireEvent.click(within(weather).getByRole('button', { name: '打开' }))
    await waitFor(() => expect(open).toHaveBeenCalledWith(`${location.origin}/apps/weather`, '_blank', 'noopener'))
  })

  it('加载失败给可重试的错误，重试后列表恢复', async () => {
    const spy = vi.spyOn(miniappsApi, 'listMy').mockRejectedValueOnce(new Error('网络断了')).mockResolvedValueOnce([app({})])
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('网络断了')
    expect(screen.getByRole('alert')).toHaveTextContent('加载失败')

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByTestId('miniapp-row-weather')).toBeInTheDocument()
    expect(spy).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
