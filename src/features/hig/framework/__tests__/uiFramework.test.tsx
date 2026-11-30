import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import { meta as uiLayoutMeta } from '@/app/routes/ui'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useChatStore } from '@/features/chat/store/chatStore'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { useWSStore } from '@/store/wsStore'
import type { PendingRequest } from '@/types/models'
import { UI_ROUTES } from '../routes'
import { UiRoot } from '../UiRoot'
import { UiBootFallback, UiShell } from '../UiShell'

vi.mock('@/i18n/I18nProvider', async () => {
  const { messages } = await import('@/i18n/messages')
  const t = (key: string, params?: Record<string, string | number>) => {
    const value = key.split('.').reduce<unknown>((acc, segment) => {
      if (!acc || typeof acc !== 'object') return undefined
      return (acc as Record<string, unknown>)[segment]
    }, messages['zh-CN'] as unknown)
    const raw = typeof value === 'string' ? value : key
    if (!params) return raw
    return raw.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`))
  }
  return { useI18n: () => ({ locale: 'zh-CN', t }) }
})

// 壳的挂载副作用会去连 WebSocket、拉好友群组——这里只验结构，不验网络。
vi.mock('../useUiBootstrap', () => ({ useUiBootstrap: () => {} }))

function renderAt(path: string, routes: Parameters<typeof createMemoryRouter>[0]) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ user: { user_id: 'u1', nickname: '测试' }, isAuthenticated: true, isRestoring: false, error: null })
  useProfileStore.setState({ profile: null, isLoading: false, error: null })
  useChatStore.setState({ totalUnreadCount: 0 })
  useFriendsStore.setState({ pendingRequests: [] })
  useWSStore.setState({ connected: false })
  useSettingsStore.setState({ theme: 'auto' })
})

const pendingRequest = (id: string): PendingRequest => ({
  request_id: id,
  request_user_id: `u-${id}`,
  request_message: null,
  request_time: '2026-01-01T00:00:00Z',
  requester_nickname: `申请者 ${id}`,
  requester_avatar_url: null,
})

describe('ProtectedRoute 的预览版选项', () => {
  it('未登录时跳到指定的登录页并带 next', async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401, headers: { 'Content-Type': 'application/json' } })))
    renderAt('/app/settings/appearance', [
      {
        path: '/app/settings/:section',
        element: (
          <ProtectedRoute unauthenticatedRoute={UI_ROUTES.auth.login} fallback={<div>预览版占位</div>}>
            <div>受保护</div>
          </ProtectedRoute>
        ),
      },
      { path: '/app/login', element: <div>登录页</div> },
    ])
    expect(screen.getByText('预览版占位')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('登录页')).toBeTruthy())
    expect(screen.queryByText('受保护')).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('UiRoot', () => {
  it('整棵树参与服务端渲染：首帧画的就是界面本身，主题等挂载后才写', async () => {
    // /ui 的样式全是静态 class，服务端就能把登录表单、外壳骨架画出来，不再先画一个「加载中」。
    // 设置里的主题在服务端读不到，所以 SSR 不写 data-theme；挂载前的暗色由 <html class="dark">
    // 经 CSS 选择器兜住，不会先亮后暗。
    const html = renderToString(
      <UiRoot>
        <div>预览内容</div>
      </UiRoot>,
    )
    expect(html).toContain('预览内容')
    expect(html).toContain('hig-wallpaper')
    expect(html).not.toContain('data-theme=')
    render(
      <UiRoot>
        <div>预览内容</div>
      </UiRoot>,
    )
    await waitFor(() => expect(screen.getByText('预览内容')).toBeTruthy())
    const root = document.querySelector('.hig') as HTMLElement
    expect(root).toBeTruthy()
    expect(root.getAttribute('data-theme')).toBe('light')
    expect(root.querySelector('.hig-wallpaper')).toBeTruthy()
    expect(root.querySelector('[data-hig-portal]')).toBeTruthy()
  })
})

describe('UiBootFallback', () => {
  it('默认：玻璃导航轨 + 内容卡片骨架，没有列表栏', () => {
    stubViewport(1280)
    render(<UiBootFallback />)
    const boot = document.querySelector('[data-ui-boot="pending"]') as HTMLElement
    expect(boot).toBeTruthy()
    expect(boot.getAttribute('role')).toBe('status')
    expect(boot.querySelector('.hig-boot-rail.hig-glass')).toBeTruthy()
    expect(boot.querySelectorAll('.hig-boot-tile')).toHaveLength(8)
    expect(boot.querySelector('.hig-boot-sidebar')).toBeNull()
    expect(boot.querySelector('.hig-boot-pane-list')).toBeNull()
    expect(boot.querySelector('.hig-boot-card')).toBeTruthy()
    expect(boot.querySelector('[data-testid="ui-content-column"]')).toBeTruthy()
    // 手机标签栏的骨架也在这份标记里（显示与否交给 CSS）
    expect(boot.querySelectorAll('.hig-boot-tabbar .hig-boot-tab')).toHaveLength(4)
    expect(boot.querySelector('.hig-boot-tabbar-separator')).toBeTruthy()
    expect(boot.querySelector('.hig-boot-tab-more')).toBeTruthy()
  })

  it('聊天页没选会话：列表骨架（侧栏 + 整页两份摆法）+ 真实空态；选了会话：气泡 + 输入栏骨架', () => {
    render(<UiBootFallback withList mode="list" listTitle="消息" content={<p>真实空态</p>} />)
    const list = document.querySelector('[data-ui-boot="pending"]') as HTMLElement
    expect(list.getAttribute('data-boot-mode')).toBe('list')
    // 留哪一份由 CSS 按断点挑；两份都在，各 7 行
    expect(list.querySelectorAll('.hig-boot-sidebar .hig-boot-row')).toHaveLength(7)
    expect(list.querySelectorAll('.hig-boot-pane-list .hig-boot-row')).toHaveLength(7)
    expect(list.querySelector('.hig-boot-list-title')?.textContent).toBe('消息')
    expect(list.querySelector('.hig-boot-pane-main')?.textContent).toContain('真实空态')
    expect(list.querySelector('.hig-boot-card')).toBeNull()
    cleanup()

    render(<UiBootFallback withList kind="chat" mode="conversation" listTitle="消息" />)
    const conv = document.querySelector('[data-ui-boot="pending"]') as HTMLElement
    expect(conv.getAttribute('data-boot-mode')).toBe('conversation')
    expect(conv.querySelectorAll('.hig-boot-bubble')).toHaveLength(5)
    expect(conv.querySelectorAll('.hig-boot-bubble--own')).toHaveLength(2)
    expect(conv.querySelector('.hig-boot-composer')).toBeTruthy()
    expect(conv.querySelector('.hig-boot-tabbar')).toBeTruthy()
    // 手机宽度下同一份标记（隐藏交给 CSS 媒体查询）
    stubViewport(390)
    cleanup()
    render(<UiBootFallback withList kind="chat" mode="conversation" />)
    const phone = document.querySelector('[data-ui-boot="pending"]') as HTMLElement
    expect(phone.querySelectorAll('.hig-boot-sidebar .hig-boot-row')).toHaveLength(7)
    expect(phone.querySelector('.hig-boot-tabbar')).toBeTruthy()
  })

  it('普通页面骨架带页面标题：首帧里有真文字', () => {
    render(<UiBootFallback title="联系人" />)
    const boot = document.querySelector('[data-ui-boot="pending"]') as HTMLElement
    expect(boot.querySelector('h1')?.textContent).toBe('联系人')
    expect(boot.getAttribute('data-boot-mode')).toBe('list')
  })
})

describe('UiShell', () => {
  it('桌面：玻璃导航轨是八条真链接（能新标签打开），当前页带 aria-current；列表栏按需出现', () => {
    stubViewport(1280)
    renderAt('/app/chat', [
      {
        path: '/app/chat',
        element: (
          <UiShell list={<div>列表栏</div>}>
            <div>内容栏</div>
          </UiShell>
        ),
      },
    ])
    const rail = screen.getByTestId('ui-rail')
    expect(rail.className).toContain('hig-glass')
    expect(rail.getAttribute('aria-label')).toBe('主导航')
    expect(rail.querySelectorAll('a.hig-sidebar-rail-item')).toHaveLength(8)
    for (const label of ['消息', '联系人', 'AI 助手', '设置']) {
      expect(screen.getByRole('link', { name: label }), label).toBeTruthy()
    }
    const chat = screen.getByRole('link', { name: '消息' })
    expect(chat.getAttribute('href')).toBe(UI_ROUTES.chat)
    expect(screen.getByRole('link', { name: '联系人' }).getAttribute('href')).toBe('/app/contacts')
    expect(chat.getAttribute('aria-current')).toBe('page')
    expect(chat.getAttribute('title')).toBe('消息')
    expect(screen.getByRole('link', { name: '联系人' }).getAttribute('aria-current')).toBeNull()
    expect(screen.getByTestId('ui-list-column').className).toContain('hig-glass')
    expect(screen.getByTestId('ui-content-column').textContent).toBe('内容栏')
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByTestId('ui-tabbar')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('平板（800px）：导航 + 列表栏 + 内容三栏并排', () => {
    stubViewport(800)
    renderAt('/app/chat', [
      {
        path: '/app/chat',
        element: (
          <UiShell list={<div>列表栏</div>}>
            <div>内容栏</div>
          </UiShell>
        ),
      },
    ])
    expect(screen.getByTestId('ui-rail')).toBeTruthy()
    expect(screen.getByTestId('ui-list-column').textContent).toBe('列表栏')
    expect(screen.getByTestId('ui-content-column').textContent).toBe('内容栏')
    expect(screen.queryByTestId('ui-tabbar')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('手机：没有导航轨，底部标签栏四枚 tab（test id 稳定，供端到端用）', () => {
    stubViewport(390)
    const router = renderAt('/app/contacts', [
      { path: '/app/contacts', element: <UiShell><div>联系人</div></UiShell> },
      { path: '/app/chat', element: <UiShell><div>消息列表</div></UiShell> },
    ])
    expect(screen.queryByTestId('ui-rail')).toBeNull()
    const tabbar = screen.getByTestId('ui-tabbar')
    expect(tabbar.tagName).toBe('NAV')
    expect(tabbar.getAttribute('aria-label')).toBe('标签栏')
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual(['消息', '联系人', 'AI 助手', '设置'])
    expect(screen.getByRole('tab', { name: '联系人' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('联系人')
    // 点标签走真导航
    fireEvent.click(screen.getByRole('tab', { name: '消息' }))
    expect(router.state.location.pathname).toBe('/app/chat')
    expect(screen.getByText('消息列表')).toBeTruthy()
    expect(screen.getByRole('tab', { name: '消息' }).getAttribute('aria-selected')).toBe('true')
    vi.unstubAllGlobals()
  })

  it('角标：消息 = 全部未读数、联系人 = 待处理好友申请；导航轨和标签栏各一份，test id 稳定', () => {
    useChatStore.setState({ totalUnreadCount: 3 })
    useFriendsStore.setState({ pendingRequests: [pendingRequest('r1'), pendingRequest('r2')] })
    stubViewport(1280)
    renderAt('/app/chat', [{ path: '/app/chat', element: <UiShell><div>内容</div></UiShell> }])
    const rail = screen.getByTestId('ui-rail')
    expect(within(rail).getByTestId('badge-chat').textContent).toContain('3')
    expect(within(rail).getByTestId('badge-contacts').textContent).toContain('2')
    // 角标长在链接里面：读屏念链接时把数字带上
    expect(within(rail).getByTestId('badge-chat').closest('a')).toBe(screen.getByRole('link', { name: '消息' }))
    cleanup()

    stubViewport(390)
    renderAt('/app/contacts', [{ path: '/app/contacts', element: <UiShell><div>联系人</div></UiShell> }])
    const tabbar = screen.getByTestId('ui-tabbar')
    expect(within(tabbar).getByTestId('badge-chat').textContent).toContain('3')
    expect(within(tabbar).getByTestId('badge-contacts').textContent).toContain('2')
    expect(within(tabbar).getByTestId('badge-chat').closest('[role="tab"]')?.getAttribute('aria-label')).toBe('消息')
    // 超过 99 显示 99+；归零就不画
    act(() => useChatStore.setState({ totalUnreadCount: 120 }))
    expect(within(screen.getByTestId('ui-tabbar')).getByTestId('badge-chat').textContent).toContain('99+')
    act(() => useChatStore.setState({ totalUnreadCount: 0 }))
    expect(within(screen.getByTestId('ui-tabbar')).queryByTestId('badge-chat')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('在线点：连上 WebSocket 时头像右下角有在线点，断开就没有', () => {
    stubViewport(1280)
    useWSStore.setState({ connected: true })
    renderAt('/app/chat', [{ path: '/app/chat', element: <UiShell><div>内容</div></UiShell> }])
    const avatarButton = screen.getByRole('button', { name: '个人资料' })
    expect(within(avatarButton).getByTestId('ui-presence').querySelector('.hig-dot')).toBeTruthy()
    expect(avatarButton.getAttribute('data-connected')).toBe('true')
    act(() => useWSStore.setState({ connected: false }))
    expect(within(screen.getByRole('button', { name: '个人资料' })).queryByTestId('ui-presence')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('头像菜单里的主题三选一绑定 useSettingsStore，当前项打勾', async () => {
    stubViewport(1280)
    const setSetting = vi.fn()
    useSettingsStore.setState({ theme: 'auto', setSetting })
    renderAt('/app/chat', [{ path: '/app/chat', element: <UiShell><div>内容</div></UiShell> }])
    fireEvent.click(screen.getByRole('button', { name: '个人资料' }))
    expect((await screen.findByRole('menuitem', { name: /跟随系统/ })).textContent).toContain('✓')
    expect(screen.getByRole('menuitem', { name: /深色/ }).textContent).not.toContain('✓')
    expect(screen.getByRole('menuitem', { name: /浅色/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: /深色/ }))
    expect(setSetting).toHaveBeenCalledWith('theme', 'dark')
    vi.unstubAllGlobals()
  })

  it('头像菜单：个人资料进预览版资料页，退出登录先弹确认', async () => {
    stubViewport(1280)
    const logout = vi.fn(async () => {})
    useAuthStore.setState({ logout })
    const router = renderAt('/app/chat', [
      { path: '/app/chat', element: <UiShell><div>内容</div></UiShell> },
      { path: '/app/profile', element: <UiShell><div>资料页</div></UiShell> },
    ])
    fireEvent.click(screen.getByRole('button', { name: '个人资料' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '个人资料' }))
    await waitFor(() => expect(screen.getByText('资料页')).toBeTruthy())
    expect(router.state.location.pathname).toBe('/app/profile')
    fireEvent.click(screen.getByRole('button', { name: '个人资料' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '退出登录' }))
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(logout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '退出登录' }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    vi.unstubAllGlobals()
  })

  it('手机会话页：标签栏收起、底部留白归零；回到列表页标签栏和留白都回来', async () => {
    stubViewport(390)
    const routes = [
      { path: '/app/chat', element: <UiShell><div>列表</div></UiShell> },
      { path: '/app/chat/:conversationId', element: <UiShell><div>会话</div></UiShell> },
    ]
    const router = renderAt('/app/chat/f-bob', routes)
    const window = document.querySelector('.hig-window') as HTMLElement
    expect(screen.getByTestId('ui-content-column').textContent).toBe('会话')
    expect(screen.queryByTestId('ui-tabbar')).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(window.getAttribute('data-tabbar')).toBe('hidden')
    expect(window.style.getPropertyValue('--hig-tabbar-inset')).toBe('0px')
    await act(async () => {
      await router.navigate(UI_ROUTES.chat)
    })
    expect(screen.getByText('列表')).toBeTruthy()
    expect(screen.getByTestId('ui-tabbar')).toBeTruthy()
    expect(document.querySelector('.hig-window')?.getAttribute('data-tabbar')).toBeNull()
    expect((document.querySelector('.hig-window') as HTMLElement).style.getPropertyValue('--hig-tabbar-inset')).toBe('84px')
    vi.unstubAllGlobals()
  })

  it('手机「更多」里有标签栏放不下的工具页（文件 / 会议 / 机器人 / 小程序），点进去是整页', async () => {
    stubViewport(390)
    const router = renderAt('/app/chat', [
      { path: '/app/chat', element: <UiShell><div>聊天</div></UiShell> },
      { path: '/app/files', element: <UiShell><div>文件页</div></UiShell> },
    ])
    fireEvent.click(screen.getByTestId('ui-tabbar-more'))
    for (const name of ['我的文件', '视频会议', '机器人', '小程序']) expect(await screen.findByRole('menuitem', { name })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: '我的文件' }))
    await waitFor(() => expect(screen.getByText('文件页')).toBeTruthy())
    expect(router.state.location.pathname).toBe('/app/files')
    vi.unstubAllGlobals()
  })

  it('手机「更多」：个人资料 / 主题 / 退出登录（先确认，复用现有登出流程）', async () => {
    stubViewport(390)
    const logout = vi.fn(async () => {})
    const setSetting = vi.fn()
    useAuthStore.setState({ logout })
    useSettingsStore.setState({ theme: 'light', setSetting })
    const router = renderAt('/app/chat', [
      { path: '/app/chat', element: <UiShell><div>聊天</div></UiShell> },
      { path: '/app/profile', element: <UiShell><div>资料页</div></UiShell> },
    ])
    expect(within(screen.getByTestId('ui-tabbar')).getByRole('button', { name: '更多功能' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '个人资料' }))
    await waitFor(() => expect(screen.getByText('资料页')).toBeTruthy())
    expect(router.state.location.pathname).toBe('/app/profile')
    // 资料页上标签栏还在（只有会话页才收起）
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /深色/ }))
    expect(setSetting).toHaveBeenCalledWith('theme', 'dark')
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '退出登录' }))
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(logout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '退出登录' }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    vi.unstubAllGlobals()
  })
})

describe('/app 布局的 meta', () => {
  it('/app/* 是正式应用：不再带预览时代的 robots noindex，祖先的 meta 照常继承', () => {
    const descriptors = uiLayoutMeta({
      matches: [
        {
          meta: [
            { name: 'robots', content: 'index,follow' },
            { name: 'viewport', content: 'width=device-width, initial-scale=1' },
          ],
        },
      ],
    } as unknown as Parameters<typeof uiLayoutMeta>[0]) ?? []
    expect(descriptors).toHaveLength(2)
    expect(descriptors).toContainEqual({ name: 'robots', content: 'index,follow' })
    expect(descriptors).toContainEqual({ name: 'viewport', content: 'width=device-width, initial-scale=1' })
    expect(descriptors.some((descriptor) => /noindex|nofollow|noarchive/.test(String((descriptor as { content?: unknown }).content)))).toBe(false)
  })
})
