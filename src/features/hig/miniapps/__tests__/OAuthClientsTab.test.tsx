import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type OAuthClient, oauthApi } from '@/features/oauth/api/oauth'
import MiniappsPage from '../MiniappsPage'

/**
 * OAuth 客户端分段（HIG 版，src/features/hig/miniapps/oauthClients.tsx）：从
 * src/features/oauth/components/__tests__/OAuthClientsPanel.test.tsx 移植（8 条用例、同一组断言）。
 * 通过 MiniappsPage 渲染在 `?tab=oauth`：HIG 版把「新建客户端」入口放在页面标题栏，分段组件自己不再有按钮。
 *
 * 与旧版不同的选择器：
 * - 复制 / 重置密钥 / 删除 收进了每行的「更多」菜单（role=menuitem），不再是三个平铺按钮；
 * - toast 走 useUiToast()（没有 sonner 的 use-toast）：mock 写法同 chat-list/__tests__/ContactsPage.test.tsx；
 * - 权限开关是 Toggle（role=switch），不是 checkbox。
 */
const hoisted = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/features/hig/framework', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/features/hig/framework')>()), useUiToast: () => hoisted.toast }))
vi.mock('@/i18n/I18nProvider', async () => {
  const { messages } = await import('@/i18n/messages')
  const t = (key: string, params?: Record<string, string | number>) => {
    const value = key.split('.').reduce<unknown>((acc, segment) => {
      if (!acc || typeof acc !== 'object') return undefined
      return (acc as Record<string, unknown>)[segment]
    }, messages['zh-CN'] as unknown)
    if (typeof value !== 'string') return key
    return params ? value.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`)) : value
  }
  return { useI18n: () => ({ locale: 'zh-CN', t }) }
})

const EXTERNAL: OAuthClient = { client_id: 'c-ext', client_type: 'external', app_name: 'Ext App', app_description: '第三方', app_homepage_url: null, app_logo_url: null, redirect_uris: ['https://example.com/cb'], allowed_scopes: ['profile', 'email'], is_active: true, created_at: '2026-09-01T00:00:00Z' }
const INTERNAL: OAuthClient = { ...EXTERNAL, client_id: 'c-int', client_type: 'internal', app_name: 'Mini App', is_active: false }

const mount = () => {
  const router = createMemoryRouter([{ path: '/app/miniapps', element: <MiniappsPage /> }], { initialEntries: ['/app/miniapps?tab=oauth'] })
  render(<RouterProvider router={router} />)
}

/** 打开某一行的「更多」菜单（菜单 portal 到 document.body，不在行子树里） */
const openMenu = async (clientId: string) => {
  const row = screen.getByTestId(`oauth-client-${clientId}`)
  fireEvent.click(within(row).getByRole('button', { name: '更多' }))
  await screen.findByRole('menu')
}

let writeText: ReturnType<typeof vi.fn>
beforeEach(() => {
  hoisted.toast.success.mockClear()
  hoisted.toast.error.mockClear()
  writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  vi.spyOn(oauthApi, 'listClients').mockResolvedValue([EXTERNAL, INTERNAL])
  vi.spyOn(oauthApi, 'deleteClient').mockResolvedValue(undefined)
  vi.spyOn(oauthApi, 'resetClientSecret').mockResolvedValue({ client_secret: 'new-secret' })
  vi.spyOn(oauthApi, 'createClient').mockResolvedValue({ client_id: 'c-new', client_secret: 'first-secret', app_name: 'New App' })
})
afterEach(() => vi.restoreAllMocks())

describe('OAuth 客户端分段（HIG 版）', () => {
  it('列表：应用名、类型标签、已停用、client_id、权限与回调；只有 external 的菜单里有「重置密钥」「删除」', async () => {
    mount()
    expect(await screen.findByText('Ext App')).toBeInTheDocument()
    expect(screen.getByText('外部')).toBeInTheDocument()
    expect(screen.getByText('内部')).toBeInTheDocument()
    expect(screen.getByText('已停用')).toBeInTheDocument()
    expect(screen.getByText('c-ext')).toBeInTheDocument()
    // INTERNAL 从 EXTERNAL 派生，没有覆盖 allowed_scopes / redirect_uris——两行因此渲染出逐字相同的
    // 「权限」「回调地址」，getByText 对这两处必然是「多个匹配」。用 within() 限定到 EXTERNAL 这一行的子树。
    const extRow = screen.getByTestId('oauth-client-c-ext')
    expect(within(extRow).getByText(/基本资料、邮箱/)).toBeInTheDocument()
    expect(within(extRow).getByText(/https:\/\/example\.com\/cb/)).toBeInTheDocument()

    await openMenu('c-ext')
    expect(screen.getByRole('menuitem', { name: '复制' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '重置密钥…' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '删除…' })).toBeInTheDocument()
    expect(screen.getAllByRole('menuitem')).toHaveLength(3)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    await openMenu('c-int')
    expect(screen.getByRole('menuitem', { name: '复制' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /重置密钥/ })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /删除/ })).toBeNull()
    expect(screen.getAllByRole('menuitem')).toHaveLength(1)
  })

  it('复制 client_id：写剪贴板并 toast「已复制」；失败 toast 失败', async () => {
    mount()
    await screen.findByText('Ext App')
    await openMenu('c-ext')
    fireEvent.click(screen.getByRole('menuitem', { name: '复制' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('c-ext'))
    expect(hoisted.toast.success).toHaveBeenCalledWith('已复制')
    // 菜单项点完即关，第二次要重新打开
    writeText.mockRejectedValueOnce(new Error('denied'))
    await openMenu('c-ext')
    fireEvent.click(screen.getByRole('menuitem', { name: '复制' }))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('复制失败'))
    expect(hoisted.toast.success).toHaveBeenCalledTimes(1)
  })

  it('删除两步确认：第一次不调；确认后调 deleteClient 并本地移除', async () => {
    mount()
    await screen.findByText('Ext App')
    await openMenu('c-ext')
    fireEvent.click(screen.getByRole('menuitem', { name: '删除…' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('删除')
    expect(oauthApi.deleteClient).not.toHaveBeenCalled()
    fireEvent.click(within(confirm).getByRole('button', { name: '确认删除' }))
    await waitFor(() => expect(oauthApi.deleteClient).toHaveBeenCalledWith('c-ext'))
    await waitFor(() => expect(screen.queryByText('Ext App')).toBeNull())
    expect(screen.getByText('Mini App')).toBeInTheDocument()
    expect(hoisted.toast.success).toHaveBeenCalledWith('已删除客户端')
  })

  it('「取消」不调 deleteClient，行还在', async () => {
    mount()
    await screen.findByText('Ext App')
    await openMenu('c-ext')
    fireEvent.click(screen.getByRole('menuitem', { name: '删除…' }))
    const confirm = await screen.findByRole('alertdialog')
    fireEvent.click(within(confirm).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(oauthApi.deleteClient).not.toHaveBeenCalled()
    expect(screen.getByText('Ext App')).toBeInTheDocument()
  })

  it('删除失败：role=alert 显示「操作失败」，行还在', async () => {
    vi.spyOn(oauthApi, 'deleteClient').mockRejectedValue(new Error('boom'))
    mount()
    await screen.findByText('Ext App')
    await openMenu('c-ext')
    fireEvent.click(screen.getByRole('menuitem', { name: '删除…' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认删除' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('操作失败')
    expect(screen.getByRole('alert')).toHaveTextContent('boom')
    expect(screen.getByText('Ext App')).toBeInTheDocument()
    expect(hoisted.toast.success).not.toHaveBeenCalled()
  })

  it('重置密钥两步确认 → 凭据 Sheet 显示新密钥；遮罩/Esc 不关，只有「我已保存」关', async () => {
    mount()
    await screen.findByText('Ext App')
    await openMenu('c-ext')
    fireEvent.click(screen.getByRole('menuitem', { name: '重置密钥…' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('重置密钥')
    expect(oauthApi.resetClientSecret).not.toHaveBeenCalled()
    fireEvent.click(within(confirm).getByRole('button', { name: '确认' }))
    await waitFor(() => expect(oauthApi.resetClientSecret).toHaveBeenCalledWith('c-ext'))
    const dialog = await screen.findByRole('dialog', { name: /客户端凭据/ })
    expect(dialog).toHaveTextContent('new-secret')
    expect(dialog).toHaveTextContent('只显示这一次')
    expect(dialog).toHaveTextContent('c-ext')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    // dismissible={false}：Escape 与点遮罩都不是退出路径
    fireEvent.mouseDown(document.querySelector('.hig-overlay') as Element)
    expect(screen.getByRole('dialog', { name: /客户端凭据/ })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: '我已保存' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /客户端凭据/ })).toBeNull())
    expect(screen.queryByTestId('oauth-secret')).toBeNull()
  })

  it('新建：名称必填、至少一条合法回调；坏回调显示校验文案且不提交；成功后进凭据 Sheet 并刷新列表', async () => {
    mount()
    await screen.findByText('Ext App')
    fireEvent.click(screen.getByRole('button', { name: '新建客户端' }))
    const form = await screen.findByRole('dialog', { name: '创建 OAuth 客户端' })
    expect(form).toHaveTextContent('权限范围')
    expect(within(form).getByRole('button', { name: '创建' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('应用名称'), { target: { value: 'New App' } })
    fireEvent.change(screen.getAllByLabelText('回调地址')[0], { target: { value: 'example.com/cb' } })
    expect(within(form).getByRole('button', { name: '创建' })).toBeDisabled()
    // 行内校验文案（不是 role=alert——那是提交失败才有的段落）
    expect(form).toHaveTextContent('回调地址必须是 http(s) 绝对地址或以 / 开头的站内路径')
    expect(within(form).queryByRole('alert')).toBeNull()
    fireEvent.change(screen.getAllByLabelText('回调地址')[0], { target: { value: 'https://new.example/cb' } })
    // 到这里 name 与唯一一条回调都已合法：先确认按钮变回可用，作为下面两条独立探针的正对照基线。
    expect(within(form).getByRole('button', { name: '创建' })).toBeEnabled()
    expect(within(form).queryByRole('alert')).toBeNull()
    // 探针 1「名称必填」：回调保持合法，只清空名称——唯一可能拦住按钮的是 appName.trim() !== ''。
    fireEvent.change(screen.getByLabelText('应用名称'), { target: { value: '' } })
    expect(within(form).getByRole('button', { name: '创建' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('应用名称'), { target: { value: 'New App' } })
    expect(within(form).getByRole('button', { name: '创建' })).toBeEnabled()
    // 探针 2「至少一条合法回调」：名称保持合法，把唯一一条回调清空——唯一可能拦住按钮的是 filled.length > 0。
    fireEvent.change(screen.getAllByLabelText('回调地址')[0], { target: { value: '' } })
    expect(within(form).getByRole('button', { name: '创建' })).toBeDisabled()
    fireEvent.change(screen.getAllByLabelText('回调地址')[0], { target: { value: 'https://new.example/cb' } })
    expect(within(form).getByRole('button', { name: '创建' })).toBeEnabled()
    fireEvent.click(within(form).getByRole('button', { name: '添加回调地址' }))
    fireEvent.change(screen.getAllByLabelText('回调地址')[1], { target: { value: '/apps/x/cb' } })
    // 默认只勾 profile；邮箱默认关、打开后进 scopes
    expect(screen.getByRole('switch', { name: '基本资料' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: '邮箱' })).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(screen.getByRole('switch', { name: '邮箱' }))
    expect(screen.getByRole('switch', { name: '邮箱' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(form).getByRole('button', { name: '创建' }))
    await waitFor(() => expect(oauthApi.createClient).toHaveBeenCalledWith({ app_name: 'New App', redirect_uris: ['https://new.example/cb', '/apps/x/cb'], scopes: ['profile', 'email'] }))
    const secret = await screen.findByRole('dialog', { name: /New App/ })
    expect(secret).toHaveTextContent('first-secret')
    expect(secret).toHaveTextContent('c-new')
    // 创建表单关掉，只剩凭据 Sheet
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.queryByRole('dialog', { name: '创建 OAuth 客户端' })).toBeNull()
    expect(oauthApi.listClients).toHaveBeenCalledTimes(2)
  })

  it('新建 Sheet：Esc 关闭且不提交', async () => {
    mount()
    await screen.findByText('Ext App')
    fireEvent.click(screen.getByRole('button', { name: '新建客户端' }))
    await screen.findByRole('dialog', { name: '创建 OAuth 客户端' })
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(oauthApi.createClient).not.toHaveBeenCalled()
    expect(screen.getByTestId('oauth-client-c-ext')).toBeInTheDocument()
  })

  it('空列表：空态 + 提示', async () => {
    vi.spyOn(oauthApi, 'listClients').mockResolvedValueOnce([])
    mount()
    expect(await screen.findByText('还没有 OAuth 客户端')).toBeInTheDocument()
    expect(screen.getByText('点击「新建客户端」注册一个外部应用')).toBeInTheDocument()
    expect(screen.getByTestId('oauth-clients-empty')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '新建客户端' })).toBeInTheDocument()
  })

  it('加载失败可重试', async () => {
    const spy = vi.spyOn(oauthApi, 'listClients').mockRejectedValueOnce(new Error('网络断了')).mockResolvedValueOnce([EXTERNAL])
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('网络断了')
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
    // 先确认错误行真的消失（钉住 load() 里的 setError(null)），再确认列表真的换成了新数据。
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(await screen.findByText('Ext App')).toBeInTheDocument()
    expect(screen.getByTestId('oauth-client-c-ext')).toBeInTheDocument()
  })
})
