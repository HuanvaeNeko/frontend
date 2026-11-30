import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { usePathname } from '@/lib/navigation'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { profileApi } from '@/features/profile/api/profile'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import SettingsPage from '../SettingsPage'

/**
 * /app/settings/:section（HIG 版）：左侧分类栏在 SETTINGS_SECTIONS 之间导航（uiSettingsPath），
 * 右侧分组卡片里的开关/分段控件直接写回 settingsStore；手机折叠时分类收进标题右侧的菜单。
 */

vi.mock('@/features/auth/api/auth', () => ({
  authApi: { getDevices: vi.fn().mockResolvedValue({ devices: [], total: 0 }), revokeDevice: vi.fn() },
}))

function PathProbe() {
  return <span data-testid="path">{usePathname()}</span>
}

const renderSettings = (section: string) => {
  const router = createMemoryRouter(
    [
      {
        path: '/app/settings/:section',
        element: (
          <>
            <PathProbe />
            <SettingsPage section={section} />
          </>
        ),
      },
      { path: '/app/profile', element: <PathProbe /> },
      { path: '/app/login', element: <PathProbe /> },
    ],
    { initialEntries: [`/app/settings/${section}`] },
  )
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  localStorage.clear()
  stubViewport(1280)
  useSettingsStore.getState().resetSettings()
  // 账户页的隐私子分区会在资料里没有隐私字段时补拉一次 profile：别打真网络
  vi.spyOn(profileApi, 'getProfile').mockRejectedValue(new Error('offline'))
  // 黑名单子分区在没加载过时会拉一次，同样别打真网络
  useFriendsStore.setState({ blacklist: [], blacklistLoaded: true })
  useAuthStore.setState({ user: { user_id: 'alice', nickname: 'Alice' }, isAuthenticated: true, isRestoring: false, error: null, signedOutByUser: false })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('SettingsPage', () => {
  it('渲染五个分区，当前分区在分类栏里被选中', () => {
    renderSettings('appearance')
    const nav = screen.getByRole('navigation', { name: '设置' })
    // 分类是真链接（能右键新标签打开），不是 button
    for (const [label, href] of [
      ['外观', '/app/settings/appearance'],
      ['通知与提醒', '/app/settings/notifications'],
      ['账户与安全', '/app/settings/account'],
      ['授权与应用', '/app/settings/apps'],
      ['关于', '/app/settings/about'],
    ] as const) {
      const link = within(nav).getByRole('link', { name: label })
      expect(link).toBeInTheDocument()
      expect(link).toHaveAttribute('href', href)
    }
    expect(within(nav).getByRole('link', { name: '外观' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { level: 1, name: '外观' })).toBeInTheDocument()
    expect(screen.getByTestId('ui-settings-section')).toBeInTheDocument()
  })

  it('点击其他分区会导航到对应的 uiSettingsPath', async () => {
    const router = renderSettings('appearance')

    await fireEvent.click(screen.getByRole('link', { name: '通知与提醒' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/settings/notifications'))
  })

  it('手机折叠时不画分类栏，分类在标题右侧的菜单里', async () => {
    stubViewport(390)
    renderSettings('appearance')

    expect(screen.queryByRole('navigation', { name: '设置' })).not.toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: '设置' }))
    expect(await screen.findByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '关于' })).toBeInTheDocument()
  })

  it('外观页的"界面动画"开关写回 settingsStore', async () => {
    const setSetting = vi.spyOn(useSettingsStore.getState(), 'setSetting')
    renderSettings('appearance')
    const toggle = screen.getByRole('switch', { name: '界面动画' })
    expect(toggle).toBeChecked()

    await fireEvent.click(toggle)

    expect(setSetting).toHaveBeenCalledWith('animationsEnabled', false)
    await waitFor(() => expect(useSettingsStore.getState().animationsEnabled).toBe(false))
  })

  it('外观页的主题单选写回 settingsStore', async () => {
    renderSettings('appearance')

    await fireEvent.click(screen.getByRole('radio', { name: '深色' }))

    await waitFor(() => expect(useSettingsStore.getState().theme).toBe('dark'))
  })

  it('通知页的"提示音"开关写回 settingsStore', async () => {
    renderSettings('notifications')

    await fireEvent.click(screen.getByRole('switch', { name: '提示音' }))

    await waitFor(() => expect(useSettingsStore.getState().soundEnabled).toBe(false))
  })

  it('账户页点"退出登录"先弹确认框，确认后才调用 logout', async () => {
    const logout = vi.spyOn(useAuthStore.getState(), 'logout').mockResolvedValue(undefined)
    renderSettings('account')

    // Row 渲染为 <button>，可访问名称包含副标题，故用前缀匹配
    await fireEvent.click(screen.getByRole('button', { name: /^退出登录/ }))
    const dialog = await screen.findByRole('alertdialog', { name: '退出登录？' })
    expect(logout).not.toHaveBeenCalled()

    await fireEvent.click(within(dialog).getByRole('button', { name: '退出登录' }))

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('外观页没有「粒子背景」开关（/app 下已没有粒子背景）', () => {
    renderSettings('appearance')
    expect(screen.queryByText(/粒子/)).not.toBeInTheDocument()
    expect(useSettingsStore.getState().particleBackground).toBe(true)
  })

  it('关于页显示版本号', () => {
    renderSettings('about')
    expect(screen.getByTestId('ui-settings-section')).toHaveTextContent('版本')
  })

  it('关于页只有版本 / 构建时间 / 下载，没有预览版与旧版入口', () => {
    renderSettings('about')
    const main = screen.getByTestId('ui-settings-section')
    expect(main).toHaveTextContent('下载')
    expect(main).not.toHaveTextContent(/预览/)
    expect(main).not.toHaveTextContent(/旧版/)
    expect(screen.queryByRole('button', { name: /旧版/ })).not.toBeInTheDocument()
  })

  it('账户页能到达隐私与黑名单子分区（手机端没有列表栏）', () => {
    stubViewport(390)
    renderSettings('account')
    expect(screen.getByText('隐私', { selector: '.hig-section-header' })).toBeInTheDocument()
    expect(screen.getByText('黑名单', { selector: '.hig-section-header' })).toBeInTheDocument()
  })
})
