import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { authApi, type DeviceInfo } from '@/features/auth/api/auth'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { type UserProfile, profileApi } from '@/features/profile/api/profile'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import { usePathname } from '@/lib/navigation'
import SettingsPage from '../SettingsPage'

/**
 * /app/settings/account（HIG 版）：设备列表（IP / 最后活跃 / 登录时间 / 安全提示）、隐私四项（写回 profileStore.updateProfile）、
 * 黑名单（friendsStore，行内确认后取消拉黑）。设备走 mock 的 authApi；toast 断言物住 useUiToast。
 */

const mockToast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('@/features/hig/framework/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hig/framework/toast')>()),
  useUiToast: () => mockToast,
}))

vi.mock('@/features/auth/api/auth', () => ({
  authApi: { getDevices: vi.fn(), revokeDevice: vi.fn() },
}))

function PathProbe() {
  return <span data-testid="path">{usePathname()}</span>
}

const profile: UserProfile = {
  user_id: 'alice',
  user_nickname: 'Alice',
  user_email: 'alice@example.com',
  user_signature: '',
  user_avatar_url: null,
  background_url: null,
  gender: 'female',
  birthday: '1999-01-02',
  region: '',
  admin: 'false',
  allow_search: true,
  search_visible_by_id: true,
  friend_request_policy: 'auto_accept',
  group_invite_policy: 'auto_accept',
  created_at: '2024-05-06T07:08:09.000Z',
  updated_at: '2024-05-06T07:08:09.000Z',
}

const device: DeviceInfo = {
  device_id: 'd1',
  device_info: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36',
  ip_address: '203.0.113.7',
  last_active_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  created_at: '2024-05-06T07:08:09.000Z',
  is_current: true,
}

const renderAccount = () => {
  const router = createMemoryRouter(
    [
      {
        path: '/app/settings/:section',
        element: (
          <>
            <PathProbe />
            <SettingsPage section="account" />
          </>
        ),
      },
      { path: '/app/profile', element: <PathProbe /> },
      { path: '/app/login', element: <PathProbe /> },
    ],
    { initialEntries: ['/app/settings/account'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  localStorage.clear()
  stubViewport(1280)
  mockToast.error.mockReset()
  mockToast.success.mockReset()
  useSettingsStore.getState().resetSettings()
  useAuthStore.setState({ user: { user_id: 'alice', nickname: 'Alice' }, isAuthenticated: true, isRestoring: false, error: null, signedOutByUser: false })
  useProfileStore.setState({ profile, isLoading: false, error: null })
  useFriendsStore.setState({ blacklist: [], blacklistLoaded: true })
  vi.mocked(authApi.getDevices).mockReset()
  vi.mocked(authApi.getDevices).mockResolvedValue({ devices: [device], total: 1 })
  vi.spyOn(profileApi, 'getProfile').mockResolvedValue(profile)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('账户与安全：设备', () => {
  it('每台设备显示 IP: 前缀、最后活跃、登录时间，列表底部有安全提示', async () => {
    renderAccount()

    const row = (await screen.findByText('Chrome 浏览器')).closest('.hig-row')
    expect(row).not.toBeNull()
    expect(row).toHaveTextContent('IP: 203.0.113.7')
    expect(row).toHaveTextContent('最后活跃: 5 分钟前')
    expect(row).toHaveTextContent(/登录时间: 2024\/5\/6 \d{2}:08:09/)
    expect(row).toHaveTextContent('当前设备')
    expect(screen.getByText('建议在公共设备使用后及时退出，发现陌生设备请立即移除并修改密码。')).toBeInTheDocument()
  })

  it('设备列表加载失败：行内错误 + 重试，并弹 toast', async () => {
    vi.mocked(authApi.getDevices).mockRejectedValueOnce(new Error('后端挂了'))
    renderAccount()

    expect(await screen.findByText('后端挂了')).toBeInTheDocument()
    expect(mockToast.error).toHaveBeenCalledWith('加载失败', '后端挂了')
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()

    await fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('Chrome 浏览器')).toBeInTheDocument()
    expect(mockToast.error).toHaveBeenCalledTimes(1)
  })

  it('设备形状不对时用通用文案报错', async () => {
    vi.mocked(authApi.getDevices).mockResolvedValueOnce({ devices: [{ device_id: 'x' } as unknown as DeviceInfo], total: 1 })
    renderAccount()

    expect(await screen.findByText('设备列表加载失败')).toBeInTheDocument()
    expect(mockToast.error).toHaveBeenCalledWith('加载失败', '设备列表加载失败')
  })
})

describe('账户与安全：隐私', () => {
  it('两个开关分别写回 allow_search / search_visible_by_id', async () => {
    const updateProfile = vi.spyOn(useProfileStore.getState(), 'updateProfile').mockResolvedValue(undefined)
    renderAccount()

    await fireEvent.click(screen.getByRole('switch', { name: '允许被搜索 / 添加' }))
    expect(updateProfile).toHaveBeenCalledWith({ allow_search: false })
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith('已保存', '现在完全不可被搜索'))

    await fireEvent.click(screen.getByRole('switch', { name: '允许通过 ID / 用户名被添加' }))
    expect(updateProfile).toHaveBeenCalledWith({ search_visible_by_id: false })
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith('已保存', '已更新用户 ID 搜索设置'))
  })

  it('两个策略分段控件写回 friend_request_policy / group_invite_policy', async () => {
    const updateProfile = vi.spyOn(useProfileStore.getState(), 'updateProfile').mockResolvedValue(undefined)
    renderAccount()

    const friend = screen.getByRole('radiogroup', { name: '好友申请处理方式' })
    expect(within(friend).getByRole('radio', { name: '自动通过' })).toHaveAttribute('aria-checked', 'true')
    await fireEvent.click(within(friend).getByRole('radio', { name: '手动处理' }))
    expect(updateProfile).toHaveBeenCalledWith({ friend_request_policy: 'manual' })
    // 保存期间分段控件禁用，等保存结束再改第二项
    const group = await screen.findByRole('radiogroup', { name: '群邀请处理方式' })
    await waitFor(() => expect(within(group).getByRole('radio', { name: '自动拒绝' })).toBeEnabled())
    await fireEvent.click(within(group).getByRole('radio', { name: '自动拒绝' }))
    expect(updateProfile).toHaveBeenCalledWith({ group_invite_policy: 'auto_reject' })
  })

  it('保存失败时弹保存失败 toast，开关保持原值', async () => {
    vi.spyOn(useProfileStore.getState(), 'updateProfile').mockRejectedValue(new Error('403'))
    renderAccount()

    await fireEvent.click(screen.getByRole('switch', { name: '允许被搜索 / 添加' }))
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('保存失败', '403'))
    expect(screen.getByRole('switch', { name: '允许被搜索 / 添加' })).toHaveAttribute('aria-checked', 'true')
  })

  it('关闭允许被搜索后，「允许通过 ID 被添加」跟着禁用', async () => {
    vi.spyOn(useProfileStore.getState(), 'updateProfile').mockImplementation(async (updates) => {
      const current = useProfileStore.getState().profile
      if (current) useProfileStore.setState({ profile: { ...current, ...updates } })
    })
    renderAccount()

    await fireEvent.click(screen.getByRole('switch', { name: '允许被搜索 / 添加' }))
    await waitFor(() => expect(screen.getByRole('switch', { name: '允许通过 ID / 用户名被添加' })).toBeDisabled())
  })

  it('资料里还没有隐私字段时先加载，加载失败显示重试', async () => {
    useProfileStore.setState({ profile: null, isLoading: false, error: null })
    vi.mocked(profileApi.getProfile).mockRejectedValueOnce(new Error('网络异常'))
    renderAccount()

    expect(await screen.findByText(/加载隐私设置失败/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('switch', { name: '允许被搜索 / 添加' })).toBeInTheDocument()
  })
})

describe('账户与安全：黑名单', () => {
  it('列出被拉黑的人，取消拉黑需在行内确认', async () => {
    const removeBlacklist = vi.spyOn(useFriendsStore.getState(), 'removeBlacklist').mockResolvedValue(undefined)
    useFriendsStore.setState({
      blacklist: [
        { user_id: 'eve', user_nickname: 'Eve', user_avatar_url: null, created_at: '2024-05-06T07:08:09.000Z' },
        { user_id: 'mallory', user_nickname: null, user_avatar_url: null, created_at: '2024-05-06T07:08:09.000Z' },
      ],
      blacklistLoaded: true,
    })
    renderAccount()

    const section = await screen.findByTestId('blacklist-section')
    expect(within(section).getByText('Eve')).toBeInTheDocument()
    expect(section).toHaveTextContent('@eve · 拉黑于')
    // 没有昵称时显示用户 ID
    expect(within(section).getAllByText('mallory').length).toBeGreaterThan(0)
    expect(removeBlacklist).not.toHaveBeenCalled()

    // 先取消
    await fireEvent.click(within(section).getAllByRole('button', { name: '取消拉黑' })[0])
    await fireEvent.click(within(section).getByRole('button', { name: '取消' }))
    expect(removeBlacklist).not.toHaveBeenCalled()

    // 再确认
    await fireEvent.click(within(section).getAllByRole('button', { name: '取消拉黑' })[0])
    await fireEvent.click(within(section).getByRole('button', { name: '确认' }))
    await waitFor(() => expect(removeBlacklist).toHaveBeenCalledWith('eve'))
  })

  it('没有拉黑任何人时显示空状态与说明', async () => {
    renderAccount()

    const section = await screen.findByTestId('blacklist-section')
    expect(within(section).getByText('没有拉黑任何人')).toBeInTheDocument()
    // 说明文字在卡片下方（旧版 hint）
    expect(screen.getByText(/^被拉黑的用户与你互相收不到对方发送的消息/)).toBeInTheDocument()
  })

  it('还没加载过黑名单时会拉一次；失败显示错误与重试', async () => {
    const loadBlacklist = vi.spyOn(useFriendsStore.getState(), 'loadBlacklist').mockRejectedValueOnce(new Error('获取黑名单失败')).mockResolvedValueOnce(undefined)
    useFriendsStore.setState({ blacklist: [], blacklistLoaded: false })
    renderAccount()

    expect(await screen.findByText('获取黑名单失败')).toBeInTheDocument()
    expect(loadBlacklist).toHaveBeenCalledTimes(1)

    await fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(screen.getByTestId('blacklist-section')).toHaveTextContent('没有拉黑任何人'))
    expect(loadBlacklist).toHaveBeenCalledTimes(2)
  })

  it('取消拉黑失败时在行内显示错误', async () => {
    vi.spyOn(useFriendsStore.getState(), 'removeBlacklist').mockRejectedValue(new Error('服务器错误'))
    useFriendsStore.setState({ blacklist: [{ user_id: 'eve', user_nickname: 'Eve', user_avatar_url: null, created_at: '2024-05-06T07:08:09.000Z' }], blacklistLoaded: true })
    renderAccount()

    const section = await screen.findByTestId('blacklist-section')
    await fireEvent.click(within(section).getByRole('button', { name: '取消拉黑' }))
    await fireEvent.click(within(section).getByRole('button', { name: '确认' }))

    expect(await within(section).findByText('取消拉黑失败: 服务器错误')).toBeInTheDocument()
  })
})
