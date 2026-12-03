import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/store/authStore'
import { setActiveLocale } from '@/i18n/translate'
import { useWSStore } from '@/store/wsStore'

/**
 * BFF 落地后，`scheduleReconnect` 里「连续失败 3 次就刷 token」那段被删掉了
 * （刷新发生在 BFF 的升级处理里，客户端手里没有 token 可刷，见 `wsStore.ts`
 * 的注释），本文件此前钉的两条刷新失败分支用例随之作废。剩下要钉的是新形状：
 * 连接地址是同源相对路径 `/ws`，且不带 token。
 *
 * 又加了一组：给上重连（`reconnectAttempts >= MAX_RECONNECT_ATTEMPTS`）之后
 * 顺带问一声 `restoreSession`——只读页面可能永远不发一次 HTTP 请求，也就永远
 * 触不到能让 `fetchWithAuth` 发现 401 的时机，死会话可以在 WS 这一层悄悄挂着。
 *
 * Task 10 评审 I2 之后又补了一条：这一声 `restoreSession` 在同一个 give-up
 * episode 里只问一次（`wsStore.ts` 的 `hasAskedSessionSinceGiveUp`），挡住
 * "放弃 → restoreSession → user 换新引用 → ChatPage 的 effect 重跑 → 再连
 * WS → 再放弃" 这个没有退避的热循环。
 */

// authStore 的真实 `restoreSession`：每个 `beforeEach`都会把它放回去，防止某条
// 用例把它换成 mock 之后泄漏进下一条（zustand 的 `setState` 是合并写入，
// 不会自动把换掉的 action 复原）。
const realRestoreSession = useAuthStore.getState().restoreSession

beforeEach(() => {
  useAuthStore.setState({ isAuthenticated: true, restoreSession: realRestoreSession })
  useWSStore.setState({ reconnectAttempts: 0, reconnecting: false, connected: false, connecting: false, ws: null })
  vi.stubGlobal('WebSocket', vi.fn())
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  useWSStore.getState().disconnect()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('连的是同源 /ws，URL 里没有 token', () => {
  useWSStore.getState().connect()
  const url = String((globalThis.WebSocket as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0])
  expect(url).toBe('/ws')
  expect(url).not.toContain('token')
})

it('重连放弃之后问一声 BFF 还登不登录着；更早的一次尝试不问', () => {
  const restoreSession = vi.fn().mockResolvedValue(undefined)
  useAuthStore.setState({ restoreSession })

  useWSStore.getState().connect()
  const ws = useWSStore.getState().ws as unknown as {
    onclose?: (event: { code: number; reason: string }) => void
  }

  // 正对照：远没到放弃的次数时，一次异常断开不该去问 BFF——没有这一句，
  // 下面的 toHaveBeenCalledTimes(1) 可能只是"任何一次断开都会问"，钉不住
  // "只在放弃时才问"这件事。
  ws.onclose?.({ code: 1006, reason: 'abnormal' })
  expect(restoreSession).not.toHaveBeenCalled()

  // MAX_RECONNECT_ATTEMPTS 是 wsStore.ts 的模块私有常量（值为 10，未导出），
  // 这里直接把 reconnectAttempts 摆到阈值上，让下一次断开落进"放弃"分支；
  // reconnecting 一并复位，避开 scheduleReconnect 开头 `state.reconnecting`
  // 那个更早的短路分支。
  useWSStore.setState({ reconnectAttempts: 10, reconnecting: false })
  ws.onclose?.({ code: 1006, reason: 'abnormal' })

  expect(restoreSession).toHaveBeenCalledTimes(1)
  expect(useWSStore.getState().error).toBe('无法连接到服务器，请刷新页面重试')
})

it('英文界面：给上重连后写进 error 的是英文（写入那一刻按当前语言取）', () => {
  useAuthStore.setState({ restoreSession: vi.fn().mockResolvedValue(undefined) })
  setActiveLocale('en-US')
  try {
    useWSStore.getState().connect()
    const ws = useWSStore.getState().ws as unknown as {
      onerror?: (event: unknown) => void
      onclose?: (event: { code: number; reason: string }) => void
    }
    ws.onerror?.({})
    expect(useWSStore.getState().error).toBe('WebSocket connection error')

    useWSStore.setState({ reconnectAttempts: 10, reconnecting: false })
    ws.onclose?.({ code: 1006, reason: 'abnormal' })
    expect(useWSStore.getState().error).toBe('Can’t connect to the server. Please refresh the page and try again.')
  } finally {
    setActiveLocale('zh-CN')
  }
})

it('同一个 give-up episode 只问一次：两次连续放弃（中间没有真正连上）只调一次 restoreSession', () => {
  // 复现 I2 的真实机制：给上之后没有任何自动重连（放弃分支只 return，不排
  // setTimeout），但外部调用方（生产环境里是 ChatPage 的 effect）可能再调一次
  // connect()——那次连接同样立刻失败，reconnectAttempts 从没被放弃分支归零过，
  // 仍然 >= 阈值，第二次 onclose 会再落进同一个放弃分支。这是**同一个 episode**
  // （中间没有一次成功的 ws.onopen），不应该再问一次。
  const restoreSession = vi.fn().mockResolvedValue(undefined)
  useAuthStore.setState({ restoreSession })

  useWSStore.getState().connect()
  const ws1 = useWSStore.getState().ws as unknown as {
    onopen?: () => void
    onclose?: (event: { code: number; reason: string }) => void
  }
  // 复位：wsStore.ts 的 `hasAskedSessionSinceGiveUp` 是模块级变量，不随
  // beforeEach 重置，上一条用例（"更早的一次尝试不问"）可能已经把它置真且
  // 没有真正连上过。用一次成功的 onopen 让这条用例从"干净"的 episode 开始，
  // 不依赖用例的声明顺序。
  ws1.onopen?.()
  useWSStore.setState({ reconnectAttempts: 10, reconnecting: false })
  ws1.onclose?.({ code: 1006, reason: 'abnormal' })
  expect(restoreSession).toHaveBeenCalledTimes(1)

  // 外部再调一次 connect()：guard（`state.connected || state.connecting`）不会
  // 挡住它，因为上一次 onclose 已经把两者都置回了 false。
  useWSStore.getState().connect()
  const ws2 = useWSStore.getState().ws as unknown as {
    onclose?: (event: { code: number; reason: string }) => void
  }
  ws2.onclose?.({ code: 1006, reason: 'abnormal' })

  expect(restoreSession).toHaveBeenCalledTimes(1)
})

/**
 * 处理器拿到的载荷。system_notification 的帧是 `{type, notification_type, data}`
 * （backend-docs groups/群聊管理.md「通知格式」），原分发规则「帧里有 data 就只交 data」
 * 把 notification_type 丢了：处理器 switch 恒走 default，好友申请、群邀请、被移出、解散……
 * 全部静默失效。现在一律交「帧里除 type 外的全部字段」。
 */
function deliver(frame: unknown) {
  const ws = useWSStore.getState().ws as unknown as { onmessage?: (event: { data: string }) => void }
  ws.onmessage?.({ data: JSON.stringify(frame) })
}

it('system_notification：notification_type 与 data 一起交给处理器', () => {
  const handler = vi.fn()
  const unsubscribe = useWSStore.getState().registerHandler('system_notification', handler)
  useWSStore.getState().connect()

  deliver({ type: 'system_notification', notification_type: 'friend_request', data: { from_nickname: '朱迪', request_id: 'r1' } })

  expect(handler).toHaveBeenCalledWith({ notification_type: 'friend_request', data: { from_nickname: '朱迪', request_id: 'r1' } })
  unsubscribe()
})

it('正对照：字段平铺的帧（presence_update，backend-docs friends/好友添加删除.md「通知格式」）交除 type 外的全部字段', () => {
  const handler = vi.fn()
  const unsubscribe = useWSStore.getState().registerHandler('presence_update', handler)
  useWSStore.getState().connect()

  deliver({ type: 'presence_update', user_id: 'bob', online: false, last_seen_at: '2026-07-08T09:30:00Z' })

  expect(handler).toHaveBeenCalledWith({ user_id: 'bob', online: false, last_seen_at: '2026-07-08T09:30:00Z' })
  unsubscribe()
})

/**
 * 发送路径。首屏直接落在会话页时，ChatWindow 的 effect（setActiveChat → markConversationRead →
 * sendMarkRead）跑在 WS 握手完成之前；原来 send() 一律 console.error，于是每次打开会话控制台
 * 都红一条（dev 下 StrictMode 双跑 effect 是两条）。现在按帧的性质分流：纯通知丢弃不出声，
 * 已读回执排队等 onopen 补发；真正的异常（中间态、send 抛错）仍然打出来。
 */
type SocketStub = { onopen?: () => void; onclose?: (event: { code: number; reason: string }) => void; send: ReturnType<typeof vi.fn> }

/** 走一遍 connect()，把 socket 桩的 send 换成 spy（vi.fn() 构造出来的实例上没有 send） */
function connectStub(): SocketStub {
  useWSStore.getState().connect()
  const ws = useWSStore.getState().ws as unknown as SocketStub
  ws.send = vi.fn()
  return ws
}

const sentFrames = (ws: SocketStub) => ws.send.mock.calls.map((call) => JSON.parse(call[0] as string))

it('send：还没连过（ws 为 null）不打 error，也不抛', () => {
  useWSStore.getState().send({ type: 'typing', target_id: 'bob' })
  expect(console.error).not.toHaveBeenCalled()
})

it('send：握手中（socket 对象在、还没 onopen）不打 error', () => {
  const ws = connectStub()
  useWSStore.getState().send({ type: 'typing', target_id: 'bob' })
  expect(console.error).not.toHaveBeenCalled()
  expect(ws.send).not.toHaveBeenCalled()
})

it('send：socket 对象在、却既没连上也不在握手（中间态）仍然 console.error', () => {
  connectStub()
  // onerror 之后、onclose 之前：connected / connecting 都已置回 false，ws 还没清
  useWSStore.setState({ connected: false, connecting: false })
  useWSStore.getState().send({ type: 'typing', target_id: 'bob' })
  expect(console.error).toHaveBeenCalledWith('WebSocket 未连接，无法发送消息', 'typing')
})

it('send：connected 标记还在但 socket 已 CLOSING → 不下发，打 error', () => {
  const ws = connectStub()
  ws.onopen?.()
  Object.assign(ws, { readyState: 2 /* CLOSING */ })
  useWSStore.getState().send({ type: 'typing', target_id: 'bob' })
  expect(ws.send).not.toHaveBeenCalled()
  expect(console.error).toHaveBeenCalledWith('WebSocket 未连接，无法发送消息', 'typing')
})

it('send：send 抛异常 → console.error', () => {
  const ws = connectStub()
  ws.onopen?.()
  ws.send.mockImplementation(() => {
    throw new Error('InvalidStateError')
  })
  useWSStore.getState().send({ type: 'typing', target_id: 'bob' })
  expect(console.error).toHaveBeenCalledWith('WebSocket 发送失败:', 'typing', expect.any(Error))
})

it('sendReliable：没连上时排队，onopen 后按序补发', () => {
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'a' })
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'b' })
  const ws = connectStub()
  expect(ws.send).not.toHaveBeenCalled()
  ws.onopen?.()
  expect(sentFrames(ws)).toEqual([
    { type: 'mark_read', target_id: 'a' },
    { type: 'mark_read', target_id: 'b' },
  ])
})

it('sendReliable：同一 dedupeKey 只留最新一条', () => {
  const ws = connectStub()
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'a', n: 1 }, 'k')
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'b' }, 'other')
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'a', n: 2 }, 'k')
  ws.onopen?.()
  expect(sentFrames(ws)).toEqual([
    { type: 'mark_read', target_id: 'a', n: 2 },
    { type: 'mark_read', target_id: 'b' },
  ])
})

it('sendReliable：socket 已 CLOSING（connected 还没来得及清）→ 排队不出声，重连后补发', () => {
  const ws = connectStub()
  ws.onopen?.()
  Object.assign(ws, { readyState: 2 /* CLOSING */ })
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'a' })
  expect(ws.send).not.toHaveBeenCalled()
  expect(console.error).not.toHaveBeenCalled()

  // 断线重连：onclose 排了一次退避重连（afterEach 的 disconnect 会清掉那个定时器），这里直接再 connect()
  ws.onclose?.({ code: 1006, reason: 'abnormal' })
  const ws2 = connectStub()
  ws2.onopen?.()
  expect(sentFrames(ws2)).toEqual([{ type: 'mark_read', target_id: 'a' }])
})

it('sendReliable：补发时 send 抛异常 → console.error，那条帧留在队首等下一次连上', () => {
  const ws = connectStub()
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'a' })
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'b' })
  ws.send.mockImplementationOnce(() => {
    throw new Error('boom')
  })
  ws.onopen?.()
  expect(console.error).toHaveBeenCalledWith('WebSocket 补发排队消息失败:', 'mark_read', expect.any(Error))

  ws.onclose?.({ code: 1006, reason: 'abnormal' })
  const ws2 = connectStub()
  ws2.onopen?.()
  expect(sentFrames(ws2)).toEqual([
    { type: 'mark_read', target_id: 'a' },
    { type: 'mark_read', target_id: 'b' },
  ])
})

it('sendMarkRead：未连接时不出声，连上后补发；已连接时立即发出', () => {
  useWSStore.getState().sendMarkRead('group', 'g1')
  expect(console.error).not.toHaveBeenCalled()
  const ws = connectStub()
  ws.onopen?.()
  expect(sentFrames(ws)).toEqual([{ type: 'mark_read', target_type: 'group', target_id: 'g1' }])

  ws.send.mockClear()
  useWSStore.getState().sendMarkRead('friend', 'bob')
  expect(sentFrames(ws)).toEqual([{ type: 'mark_read', target_type: 'friend', target_id: 'bob' }])
})

it('disconnect 清空排队帧：退出登录后不把上一个账号的回执带过去', () => {
  useWSStore.getState().sendReliable({ type: 'mark_read', target_id: 'a' })
  useWSStore.getState().disconnect()
  const ws = connectStub()
  ws.onopen?.()
  expect(ws.send).not.toHaveBeenCalled()
})
