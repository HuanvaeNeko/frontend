import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { webrtcApi } from '@/features/webrtc/api/webrtc'
import MeetingPage from '../MeetingPage'

/** t 用真实 zh-CN 字典查（带参数替换）：下面按中文文案找按钮 / 断言 toast */
vi.mock('@/i18n/I18nProvider', async () => {
  const { messages } = await import('@/i18n/messages')
  const t = (key: string, params?: Record<string, string | number>) => {
    const value = key.split('.').reduce<unknown>((acc, segment) => {
      if (!acc || typeof acc !== 'object') return undefined
      return (acc as Record<string, unknown>)[segment]
    }, messages['zh-CN'] as unknown)
    if (typeof value !== 'string') return key
    return value.replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`))
  }
  return { useI18n: () => ({ locale: 'zh-CN', t }) }
})

// 只替换 useUiToast：其它框架组件保持原样（与 ContactsPage.test 一致）
const hoisted = vi.hoisted(() => ({
  toast: { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))
vi.mock('@/features/hig/framework/toast', () => ({ useUiToast: () => hoisted.toast }))

type CreateResult = Awaited<ReturnType<typeof webrtcApi.createRoom>>
type JoinResult = Awaited<ReturnType<typeof webrtcApi.joinRoom>>

const USER_INFO = { user_id: 'alice', nickname: 'alice', avatar_url: null, is_authenticated: true }

const created = (roomId: string, token: string): CreateResult => ({
  room_id: roomId,
  password: '',
  max_participants: 5,
  participant_id: 'p_creator',
  ws_token: token,
  token_expires_at: '2026-12-06T12:10:00Z',
  user_info: USER_INFO,
})

const joined = (token: string): JoinResult => ({
  participant_id: 'p_1',
  ws_token: token,
  ice_servers: [],
  token_expires_at: '2026-12-06T12:10:00Z',
  user_info: USER_INFO,
})

const renderPage = () => {
  const router = createMemoryRouter([{ path: '*', element: <MeetingPage /> }], { initialEntries: ['/app/meeting'] })
  render(<RouterProvider router={router} />)
  return router
}
const locationOf = (router: ReturnType<typeof createMemoryRouter>) => `${router.state.location.pathname}${router.state.location.search}`
/** Sheet 底部的动作按钮：大厅里也有同名按钮，所以限定在 dialog 里找 */
const footerButton = (sheet: HTMLElement, name: string) => within(sheet.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name })

describe('MeetingPage', () => {
  let createRoom: ReturnType<typeof vi.spyOn>
  let joinRoom: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    Object.values(hoisted.toast).forEach((fn) => fn.mockReset())
    createRoom = vi.spyOn(webrtcApi, 'createRoom')
    joinRoom = vi.spyOn(webrtcApi, 'joinRoom')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('渲染标题、说明、两颗入口按钮与四条特性', () => {
    renderPage()
    expect(screen.getByTestId('meeting-page')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('WebRTC 视频通话')
    expect(screen.getByText('创建房间后，分享房间号和密码给朋友，即可开始视频通话')).toBeInTheDocument()
    expect(screen.getByTestId('meeting-create')).toHaveTextContent('创建房间')
    expect(screen.getByTestId('meeting-join')).toHaveTextContent('加入房间')
    for (const text of ['无需登录即可加入房间', '自动分配最优 TURN 服务器', '支持多人视频通话', '端到端加密传输']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.queryByTestId('meeting-create-sheet')).toBeNull()
    expect(screen.queryByTestId('meeting-join-sheet')).toBeNull()
  })

  it('创建房间：带 name / password / max_participants 调接口，成功后跳 creator 地址', async () => {
    createRoom.mockResolvedValue(created('R1', 'T1'))
    const router = renderPage()

    fireEvent.click(screen.getByTestId('meeting-create'))
    const sheet = await screen.findByTestId('meeting-create-sheet')
    expect(screen.getByRole('dialog', { name: '创建视频房间' })).toContainElement(sheet)

    fireEvent.change(screen.getByLabelText('房间名称（可选）'), { target: { value: '周末例会' } })
    fireEvent.change(screen.getByLabelText('房间密码（可选）'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('radio', { name: '10' }))
    expect(screen.getByText('10人')).toBeInTheDocument()
    fireEvent.click(footerButton(sheet, '创建房间'))

    await waitFor(() => expect(createRoom).toHaveBeenCalledWith({ name: '周末例会', password: 'secret', max_participants: 10 }))
    await waitFor(() => expect(locationOf(router)).toBe('/app/video-meeting?room=R1&token=T1&creator=true&pwd=secret'))
    expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '房间创建成功！正在跳转...')
    expect(screen.queryByTestId('meeting-create-sheet')).toBeNull()
  })

  it('创建房间：不填名称 / 密码时不带这两个字段，地址也不带 pwd', async () => {
    createRoom.mockResolvedValue(created('R2', 'T2'))
    const router = renderPage()
    fireEvent.click(screen.getByTestId('meeting-create'))
    const sheet = await screen.findByTestId('meeting-create-sheet')
    expect(screen.getByRole('radio', { name: '5' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: '20' }))
    fireEvent.click(footerButton(sheet, '创建房间'))

    await waitFor(() => expect(createRoom).toHaveBeenCalledWith({ name: undefined, password: undefined, max_participants: 20 }))
    await waitFor(() => expect(locationOf(router)).toBe('/app/video-meeting?room=R2&token=T2&creator=true'))
  })

  it('创建房间：接口报错 → 「创建失败」toast 带后端信息，不跳转', async () => {
    createRoom.mockRejectedValue(new Error('服务器开小差'))
    const router = renderPage()
    fireEvent.click(screen.getByTestId('meeting-create'))
    const sheet = await screen.findByTestId('meeting-create-sheet')
    fireEvent.click(footerButton(sheet, '创建房间'))

    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('创建失败', '服务器开小差'))
    expect(locationOf(router)).toBe('/app/meeting')
    expect(screen.getByTestId('meeting-create-sheet')).toBeInTheDocument()
  })

  it('加入房间：房间号必填，成功后跳带 name 的地址', async () => {
    joinRoom.mockResolvedValue(joined('WS'))
    const router = renderPage()

    fireEvent.click(screen.getByTestId('meeting-join'))
    const sheet = await screen.findByTestId('meeting-join-sheet')
    expect(screen.getByRole('dialog', { name: '加入视频房间' })).toContainElement(sheet)

    // 空房间号：行内报错 + toast，不调接口
    fireEvent.click(footerButton(sheet, '加入房间'))
    expect(hoisted.toast.error).toHaveBeenCalledWith('错误', '请输入房间号')
    expect(screen.getByRole('alert')).toHaveTextContent('请输入房间号')
    expect(joinRoom).not.toHaveBeenCalled()

    fireEvent.change(screen.getByTestId('meeting-room-id'), { target: { value: ' R8K2QF ' } })
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.change(screen.getByLabelText(/密码/), { target: { value: '123' } })
    fireEvent.change(screen.getByLabelText(/昵称/), { target: { value: ' 路人甲 ' } })
    fireEvent.click(footerButton(sheet, '加入房间'))

    await waitFor(() => expect(joinRoom).toHaveBeenCalledWith('R8K2QF', { password: '123', display_name: '路人甲' }))
    await waitFor(() => expect(locationOf(router)).toBe('/app/video-meeting?room=R8K2QF&token=WS&name=%E8%B7%AF%E4%BA%BA%E7%94%B2'))
    expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '已加入房间！正在跳转...')
    expect(screen.queryByTestId('meeting-join-sheet')).toBeNull()
  })

  it('加入房间：不填昵称时地址不带 name，display_name 用 Anonymous', async () => {
    joinRoom.mockResolvedValue(joined(''))
    const router = renderPage()
    fireEvent.click(screen.getByTestId('meeting-join'))
    const sheet = await screen.findByTestId('meeting-join-sheet')
    fireEvent.change(screen.getByTestId('meeting-room-id'), { target: { value: 'R8K2QF' } })
    fireEvent.click(footerButton(sheet, '加入房间'))

    await waitFor(() => expect(joinRoom).toHaveBeenCalledWith('R8K2QF', { password: '', display_name: 'Anonymous' }))
    await waitFor(() => expect(locationOf(router)).toBe('/app/video-meeting?room=R8K2QF&token='))
  })

  it('加入房间：401 / 404 / 400 由 webrtc.ts 映射成「加入失败」toast 的说明', async () => {
    // 不 mock joinRoom：用假 fetch 走真实的状态码 → 文案映射
    joinRoom.mockRestore()
    const cases: Array<[number, string]> = [
      [401, '密码错误'],
      [404, '房间不存在'],
      [400, '房间已过期或已满'],
    ]
    for (const [status, message] of cases) {
      cleanup()
      Object.values(hoisted.toast).forEach((fn) => fn.mockReset())
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status, json: async () => ({}) }))
      const router = renderPage()
      fireEvent.click(screen.getByTestId('meeting-join'))
      const sheet = await screen.findByTestId('meeting-join-sheet')
      fireEvent.change(screen.getByTestId('meeting-room-id'), { target: { value: 'R8K2QF' } })
      fireEvent.click(footerButton(sheet, '加入房间'))

      await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('加入失败', message))
      expect(hoisted.toast.success).not.toHaveBeenCalled()
      expect(locationOf(router)).toBe('/app/meeting')
      expect(screen.getByTestId('meeting-join-sheet')).toBeInTheDocument()
    }
  })
})
