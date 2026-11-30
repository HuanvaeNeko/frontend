import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { UiNotCoveredPage } from '../UiNotCoveredPage'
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
})

describe('ProtectedRoute 的预览版选项', () => {
  it('未登录时跳到指定的登录页并带 next', async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401, headers: { 'Content-Type': 'application/json' } })))
    renderAt('/ui/settings/appearance', [
      {
        path: '/ui/settings/:section',
        element: (
          <ProtectedRoute unauthenticatedRoute={UI_ROUTES.auth.login} fallback={<div>预览版占位</div>}>
            <div>受保护</div>
          </ProtectedRoute>
        ),
      },
      { path: '/ui/login', element: <div>登录页</div> },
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
    expect(boot.querySelectorAll('.hig-boot-tile')).toHaveLength(4)
    expect(boot.querySelector('.hig-boot-sidebar')).toBeNull()
    expect(boot.querySelector('.hig-boot-pane-list')).toBeNull()
    expect(boot.querySelector('.hig-boot-card')).toBeTruthy()
    expect(boot.querySelector('[data-testid="ui-content-column"]')).toBeTruthy()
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
  it('桌面：玻璃导航轨四项，当前页带 aria-current；列表栏按需出现', () => {
    stubViewport(1280)
    renderAt('/ui/chat', [
      {
        path: '/ui/chat',
        element: (
          <UiShell list={<div>列表栏</div>}>
            <div>内容栏</div>
          </UiShell>
        ),
      },
    ])
    const rail = screen.getByTestId('ui-rail')
    expect(rail.className).toContain('hig-glass')
    for (const label of ['消息', '联系人', 'AI 助手', '设置']) {
      expect(screen.getByRole('button', { name: label }), label).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: '消息' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('button', { name: '联系人' }).getAttribute('aria-current')).toBeNull()
    expect(screen.getByTestId('ui-list-column').className).toContain('hig-glass')
    expect(screen.getByTestId('ui-content-column').textContent).toBe('内容栏')
    expect(screen.queryByRole('tab')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('手机：没有导航轨，底部标签栏四枚 tab', () => {
    stubViewport(390)
    renderAt('/ui/contacts', [{ path: '/ui/contacts', element: <UiShell><div>联系人</div></UiShell> }])
    expect(screen.queryByTestId('ui-rail')).toBeNull()
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual(['消息', '联系人', 'AI 助手', '设置'])
    expect(screen.getByRole('tab', { name: '联系人' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('联系人')
    vi.unstubAllGlobals()
  })

  it('头像菜单：个人资料进预览版资料页，退出登录先弹确认', async () => {
    stubViewport(1280)
    const logout = vi.fn(async () => {})
    useAuthStore.setState({ logout })
    const router = renderAt('/ui/chat', [
      { path: '/ui/chat', element: <UiShell><div>内容</div></UiShell> },
      { path: '/ui/profile', element: <UiShell><div>资料页</div></UiShell> },
    ])
    fireEvent.click(screen.getByRole('button', { name: '个人资料' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '个人资料' }))
    await waitFor(() => expect(screen.getByText('资料页')).toBeTruthy())
    expect(router.state.location.pathname).toBe('/ui/profile')
    fireEvent.click(screen.getByRole('button', { name: '个人资料' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '退出登录' }))
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(logout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '退出登录' }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    vi.unstubAllGlobals()
  })
})

describe('UiNotCoveredPage', () => {
  it('把 /ui/xxx 映射回 /app/xxx', async () => {
    const router = renderAt('/ui/files', [
      { path: '/ui/files', element: <UiNotCoveredPage path="files" /> },
      { path: '/app/files', element: <div>旧版文件页</div> },
    ])
    fireEvent.click(screen.getByRole('button', { name: '去旧版界面看这一页' }))
    await waitFor(() => expect(screen.getByText('旧版文件页')).toBeTruthy())
    expect(router.state.location.pathname).toBe('/app/files')
  })
})
