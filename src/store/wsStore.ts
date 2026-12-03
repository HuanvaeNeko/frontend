import { create } from 'zustand'
import { useAuthStore } from '@/features/auth/store/authStore'
import { registerSessionReset } from '@/lib/sessionScope'
import { translate } from '@/i18n/translate'

// =============================================
// WebSocket 消息类型定义（匹配后端文档）
// =============================================

// 新消息通知（好友/群聊统一格式）
export interface WSNewMessage {
  type: 'new_message'
  source_type: 'friend' | 'group'
  source_id: string
  message_uuid: string
  sender_id: string
  sender_nickname: string
  sender_avatar_url: string
  content: string
  message_type: 'text' | 'image' | 'video' | 'file' | 'system'
  seq: number
  timestamp: string
  file_uuid?: string
  file_url?: string
  file_size?: number
  file_hash?: string
  image_width?: number
  image_height?: number
}

// 消息撤回通知
export interface WSMessageRecalled {
  type: 'message_recalled'
  source_type: 'friend' | 'group'
  source_id: string
  message_uuid: string
  recalled_by: string
}

// 系统通知（好友/群聊系统事件）
export interface WSSystemNotification {
  type: 'system_notification'
  notification_type:
    | 'friend_request'
    | 'friend_request_approved'
    | 'friend_request_rejected'
    | 'friend_deleted'
    | 'group_invite'
    | 'group_join_request'
    | 'group_join_approved'
    | 'group_removed'
    | 'group_disbanded'
    | 'group_notice_updated'
    | 'owner_transferred'
    | 'admin_set'
    | 'admin_removed'
    | 'member_muted'
    | 'member_unmuted'
    | 'group_info_updated'
    | 'group_avatar_updated'
  data: Record<string, unknown>
}

// 好友请求通知数据
export interface FriendRequestData {
  from_user_id: string
  from_nickname: string
  message: string
  request_id: string
}

// 好友请求通过通知数据
export interface FriendRequestApprovedData {
  friend_id: string
  friend_nickname: string
  friend_avatar_url: string
  add_time: string
}

// 好友请求拒绝通知数据
export interface FriendRequestRejectedData {
  user_id: string
  user_nickname: string
  reason?: string
}

// 好友删除通知数据
export interface FriendDeletedData {
  friend_id: string
  friend_nickname: string
  deleted_at: string
}

// 群邀请通知数据
export interface GroupInviteData {
  group_id: string
  group_name: string
  inviter_id: string
  inviter_nickname: string
  message?: string
  request_id: string
}

// 入群申请通知数据
export interface GroupJoinRequestData {
  group_id: string
  group_name: string
  user_id: string
  user_nickname: string
  message?: string
  request_id: string
}

// 入群申请通过通知数据
export interface GroupJoinApprovedData {
  group_id: string
  group_name: string
  group_avatar_url: string
  role: string
  approved_by: string
}

// 被移出群聊通知数据
export interface GroupRemovedData {
  group_id: string
  group_name: string
  removed_by: string
  reason?: string
}

// 群解散通知数据
export interface GroupDisbandedData {
  group_id: string
  group_name: string
  disbanded_by: string
}

// 群公告更新通知数据
export interface GroupNoticeUpdatedData {
  group_id: string
  group_name: string
  notice_id: string
  title: string
  content_preview: string
  publisher_id: string
  publisher_nickname: string
}

// 群主转让通知数据
export interface OwnerTransferredData {
  group_id: string
  group_name: string
  old_owner_id: string
  old_owner_nickname: string
  new_owner_id: string
  new_owner_nickname: string
  transferred_at: string
}

// 管理员设置/取消通知数据
export interface AdminChangeData {
  group_id: string
  group_name: string
  target_user_id: string
  target_nickname: string
  operator_id: string
  operator_nickname: string
  set_at?: string
  removed_at?: string
}

// 禁言/解禁通知数据
export interface MuteChangeData {
  group_id: string
  group_name: string
  target_user_id: string
  target_nickname: string
  operator_id: string
  operator_nickname: string
  mute_until?: string
  muted_at?: string
  unmuted_at?: string
}

// 在线状态通知
export interface WSOnlineStatus {
  type: 'online_status'
  data: {
    user_id: string
    status: 'online' | 'offline'
  }
}

// 文件上传完成通知（好友/群聊文件上传 confirm 后触发）
export interface WSFileUploaded {
  type: 'file_uploaded'
  data: {
    file_uuid: string
    file_url: string
    conversation_type: 'private' | 'group'
    conversation_id: string
    message_uuid: string
    message_send_time: string
  }
}

// =============================================
// 连接成功消息
// =============================================

export interface WSConnectedMessage {
  type: 'connected'
  unread_summary: {
    total_count: number
    friend_unreads: Array<{
      friend_id: string
      unread_count: number
      last_message_preview: string | null
      last_message_time: string | null
    }>
    group_unreads: Array<{
      group_id: string
      unread_count: number
      last_message_preview: string | null
      last_message_time: string | null
    }>
  }
}

// 已读同步通知
export interface WSReadSync {
  type: 'read_sync'
  source_type: 'friend' | 'group'
  source_id: string
  reader_id: string
  read_at: string
}

// 所有 WebSocket 消息类型联合
export type WSMessage =
  | WSConnectedMessage
  | WSNewMessage
  | WSMessageRecalled
  | WSSystemNotification
  | WSReadSync
  | WSOnlineStatus
  | WSFileUploaded
  | { type: string; data?: unknown; [key: string]: unknown }

type MessageHandler<T = unknown> = (data: T) => void

/** 客户端发往后端的帧 */
interface WSOutgoingMessage {
  type: string
  [key: string]: unknown
}

interface WSState {
  ws: WebSocket | null
  connected: boolean
  connecting: boolean
  reconnecting: boolean
  reconnectAttempts: number
  error: string | null
  lastPingTime: number | null

  // 消息处理器
  messageHandlers: Map<string, Set<MessageHandler>>

  // Actions
  connect: () => void
  disconnect: () => void
  /** 即发即弃：连接没就绪就丢弃，不报错（纯通知类帧用它——晚到的通知比没有更糟） */
  send: (message: WSOutgoingMessage) => void
  /** 必须送达的帧（已读回执）：连接没就绪就排队，连上后按序补发。同一 `dedupeKey` 只留最新一条 */
  sendReliable: (message: WSOutgoingMessage, dedupeKey?: string) => void
  sendMarkRead: (targetType: 'friend' | 'group', targetId: string) => void
  registerHandler: <T>(type: string, handler: MessageHandler<T>) => () => void
  unregisterHandler: (type: string, handler: MessageHandler) => void
}

const MAX_RECONNECT_ATTEMPTS = 10
const RECONNECT_BASE_DELAY = 1000 // 1 秒
const PING_INTERVAL = 30000 // 30 秒
// 排队待补发的帧的上限：正常使用攒不到这么多，能攒到说明连接一直没恢复，再攒下去只是在
// 下一次连上时补一大串过期回执。超出的从最旧的丢。
const MAX_PENDING_RELIABLE = 100

export const useWSStore = create<WSState>((set, get) => {
  let pingInterval: ReturnType<typeof setInterval> | null = null
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null
  // 用于跟踪当前活跃的 WebSocket 实例，防止旧实例的回调干扰新实例
  let activeWsId = 0
  // I2（Task 10 评审）：给上重连之后问的那一声 restoreSession，200 时若 user
  // 换了新引用会经 ChatPage 的 effect（依赖数组里有 user）重新触发 connectWS，
  // 新连接一样连不上、一样放弃，于是"放弃 → restoreSession → 新引用 → connectWS
  // → 放弃"会在没有任何退避的情况下无限循环。这里在"给上"这一侧本身掐一道：
  // 同一个 give-up episode（从上一次真正连上，即 ws.onopen，到下一次连上之间）
  // 只问一次；即使 episode 内又有外部调用方（ChatPage 的 effect 正是这样一个
  // 调用方）重新调了 connect()、新连接又立刻失败，也不会再问第二次。
  // 真正的引用稳定性修在 authStore.restoreSession 那一侧（AP(b)）——两处一起
  // 才彻底断环，这里是外层兜底，不依赖对方也成立。
  let hasAskedSessionSinceGiveUp = false
  // 连接就绪前攒下的「必须送达」帧（见 `sendReliable`）。放模块闭包而不是 store 字段：
  // 它不是任何组件要订阅的状态，放进 store 只会让每次入队 / 出队都多一轮订阅比较。
  const pendingReliable: { message: WSOutgoingMessage; key?: string }[] = []

  /** socket 此刻真能写。浏览器里 CONNECTING 态调 send() 会抛 InvalidStateError，CLOSING / CLOSED 态
   *  则静默丢弃——两种都算「没发出去」，所以不能只看 `connected` 标记，还要看 readyState。
   *  两者都要满足：readyState 已 OPEN 而 `connected` 还是 false（或反过来）说明 store 和 socket 脱节了，
   *  这种帧宁可不下发，让下面的分支把它打出来。测试桩上没有 readyState（undefined），退回只看标记。 */
  const isWritable = (ws: WebSocket | null, connected: boolean): ws is WebSocket => {
    if (!ws || !connected) return false
    const readyState = (ws as { readyState?: number }).readyState
    return readyState === undefined || readyState === 1 /* WebSocket.OPEN */
  }

  /** 把排队的帧按序发出。只在 socket 可写时调用；哪一条发不出去就停在那儿，剩下的等下一次 onopen。 */
  const flushReliable = (ws: WebSocket) => {
    while (pendingReliable.length > 0) {
      const next = pendingReliable[0]
      try {
        ws.send(JSON.stringify(next.message))
      } catch (error) {
        console.error('WebSocket 补发排队消息失败:', next.message.type, error)
        return
      }
      pendingReliable.shift()
    }
  }

  const clearTimers = () => {
    if (pingInterval) {
      clearInterval(pingInterval)
      pingInterval = null
    }
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout)
      reconnectTimeout = null
    }
  }

  const scheduleReconnect = async () => {
    const state = get()
    if (state.reconnecting || state.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      if (state.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        set({ error: translate('errors.ws.unreachable'), reconnecting: false })

        // 给上重连不等于「还登录着」：这是一个只读页面，可能从头到尾不发一次
        // HTTP 请求，也就永远不会触发那个能让 `fetchWithAuth` 发现 401 并
        // `clearAuth()` 的时机——死会话可以在 WS 这一层悄悄挂着，用户盯着一句
        // "无法连接到服务器"却不知道其实是该重新登录了。这里借这个时机顺带
        // 问一声 BFF「我还在登录吗」：`restoreSession` 的 401 分支会自己跑
        // `clearAuth()` + `ProtectedRoute` 的正常跳转，502 / 网络失败分支保持
        // 现状——不把"服务器暂时连不上"误判成"该登出了"。
        //
        // AP(a)：同一个 give-up episode 只问一次（见上方 `hasAskedSessionSinceGiveUp`
        // 的注释）——没有这道挡板，`restoreSession` 200 时若换了新的 user 引用，
        // 会经 `ChatPage` 的 effect 重新触发 `connectWS()`，新连接一样立刻放弃，
        // 在没有任何退避的情况下反复问 BFF。
        if (!hasAskedSessionSinceGiveUp) {
          hasAskedSessionSinceGiveUp = true
          void useAuthStore.getState().restoreSession()
        }
      }
      return
    }

    const attempts = state.reconnectAttempts

    // ⚠️ 这里原来有一段「连续失败 3 次就刷 token 再重连」。BFF 落地后删掉了：
    // 刷新发生在 BFF 的升级处理里（server/ws/proxy.ts 的 resolveWsToken），
    // 客户端手里没有 token 可刷。上游因 access token 到期关闭时，BFF 用它的
    // close code 关浏览器侧，下面的退避重连会触发新一次升级，那一次自然带上
    // 刷新后的 token。

    set({ reconnecting: true })

    // 指数退避重连
    const delay = Math.min(
      RECONNECT_BASE_DELAY * Math.pow(2, attempts),
      30000 // 最大 30 秒
    )

    console.log(`将在 ${delay / 1000} 秒后重连 (第 ${attempts + 1} 次尝试)`)

    reconnectTimeout = setTimeout(() => {
      set(s => ({ reconnectAttempts: s.reconnectAttempts + 1, reconnecting: false }))
      get().connect()
    }, delay)
  }

  return {
    ws: null,
    connected: false,
    connecting: false,
    reconnecting: false,
    reconnectAttempts: 0,
    error: null,
    lastPingTime: null,
    messageHandlers: new Map(),

    connect: () => {
      const state = get()
      const authStore = useAuthStore.getState()

      if (!authStore.isAuthenticated) {
        console.warn('未登录，无法连接 WebSocket')
        return
      }

      // 如果已连接或正在连接，直接返回
      if (state.connected || state.connecting) {
        return
      }

      // 递增 wsId，使旧 WS 的回调失效
      const wsId = ++activeWsId

      // 如果有旧的 WebSocket，静默关闭（用 1000 防止触发重连）
      if (state.ws) {
        try {
          state.ws.onclose = null
          state.ws.onerror = null
          state.ws.onmessage = null
          state.ws.onopen = null
          state.ws.close(1000, 'Replacing connection')
        } catch {
          // 忽略关闭错误
        }
      }

      clearTimers()
      set({ connecting: true, error: null, reconnecting: false })

      try {
        // 同源相对地址：协议由浏览器按 location 推（https → wss）。
        // **不带 token** —— 凭证是 httpOnly cookie，BFF 在升级时用它查会话、
        // 惰性刷新，再开上游 ws://edge:8787/ws?token=…。token 从此不出现在
        // 浏览器、URL、浏览器历史与前端日志里（上线前控制台一行日志会打出
        // 两个完整 JWT，那正是这条要消灭的）。
        const url = '/ws'

        console.log('🔌 连接 WebSocket...')
        const ws = new WebSocket(url)

        ws.onopen = () => {
          // 如果这个 ws 已经不是最新的，忽略
          if (wsId !== activeWsId) {
            ws.close(1000, 'Stale connection')
            return
          }
          console.log('✅ WebSocket 已连接')
          // AP(a)：真正连上了，说明上一个 give-up episode（如果有的话）已经结束，
          // 下一次给上重连要能重新问一次 restoreSession。
          hasAskedSessionSinceGiveUp = false
          set({
            connected: true,
            connecting: false,
            reconnecting: false,
            reconnectAttempts: 0,
            error: null
          })
          // 连上之前攒下的已读回执等在这里补发。要在 set 之后：sendReliable 的即时分支读的是 connected 标记。
          flushReliable(ws)

          // 启动心跳
          pingInterval = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }))
              set({ lastPingTime: Date.now() })
            }
          }, PING_INTERVAL)
        }

        ws.onmessage = (event) => {
          // 如果这个 ws 已经不是最新的，忽略
          if (wsId !== activeWsId) return

          try {
            const message: WSMessage = JSON.parse(event.data)

            // 处理 pong 消息
            if (message.type === 'pong') {
              return
            }

            console.log('📨 收到消息:', message.type)

            // 调用对应的处理器
            const handlers = get().messageHandlers.get(message.type)
            if (handlers) {
              handlers.forEach(handler => {
                try {
                  // 载荷 = 帧里除 type 外的全部字段。不能「有 data 就只交 data」：system_notification 是
                  // {type, notification_type, data}（backend-docs groups/群聊管理.md「通知格式」），
                  // 只交 data 会丢掉 notification_type——处理器恒走 default，好友申请、群邀请、
                  // 被移出、解散……全部静默失效。（原来还有一条「只有 data 一个键就交 data 本身」，
                  // 只为 typing 帧服务；后端没有 typing 协议，随「正在输入」的死代码一起删了。）
                  const { type: _type, ...rest } = message as { type: string } & Record<string, unknown>
                  handler(rest)
                } catch (error) {
                  console.error(`消息处理器错误 (${message.type}):`, error)
                }
              })
            }

            // 也调用通配符处理器
            const allHandlers = get().messageHandlers.get('*')
            if (allHandlers) {
              allHandlers.forEach(handler => {
                try {
                  handler(message)
                } catch (error) {
                  console.error('通配符消息处理器错误:', error)
                }
              })
            }
          } catch (error) {
            console.error('解析消息失败:', error)
          }
        }

        ws.onerror = (event) => {
          // 如果这个 ws 已经不是最新的，忽略
          if (wsId !== activeWsId) return
          
          // 如果是正在连接状态，可能是服务器暂时不可用，降级为 warn
          if (get().connecting) {
            console.warn('⚠️ WebSocket 连接失败 (正在重连...)', event)
          } else {
            console.error('❌ WebSocket 连接错误', event)
          }
          
          set({
            error: translate('errors.ws.connectionError'),
            connected: false,
            connecting: false
          })
        }

        ws.onclose = (event) => {
          // 如果这个 ws 已经不是最新的，忽略（防止旧实例覆盖新实例状态）
          if (wsId !== activeWsId) return

          console.log('🔌 WebSocket 已断开:', event.code, event.reason)
          set({
            connected: false,
            connecting: false,
            ws: null
          })

          clearTimers()

          // 正常关闭（1000）或用户主动断开不重连
          if (event.code !== 1000 && event.code !== 1001) {
            scheduleReconnect()
          }
        }

        set({ ws })
      } catch (error) {
        console.error('创建 WebSocket 连接失败:', error)
        set({
          error: error instanceof Error ? error.message : translate('errors.ws.connectFailed'),
          connected: false,
          connecting: false
        })
        scheduleReconnect()
      }
    },

    disconnect: () => {
      const state = get()
      clearTimers()
      // 递增 wsId 使旧回调全部失效
      activeWsId++
      // 退出登录：攒下的回执是上一个账号的，不能带到下一次登录后补发
      pendingReliable.length = 0

      if (state.ws) {
        try {
          state.ws.onclose = null
          state.ws.onerror = null
          state.ws.onmessage = null
          state.ws.onopen = null
          state.ws.close(1000, 'User disconnect')
        } catch {
          // 忽略
        }
        set({
          ws: null,
          connected: false,
          connecting: false,
          reconnecting: false,
          reconnectAttempts: 0
        })
      }
    },

    send: (message) => {
      const { ws, connected, connecting } = get()
      if (isWritable(ws, connected)) {
        try {
          ws.send(JSON.stringify(message))
        } catch (error) {
          // 可写却抛了：才是真正的发送异常，要能看见
          console.error('WebSocket 发送失败:', message.type, error)
        }
        return
      }
      // 没发出去的分三类：
      // - `ws` 为 null：还没连过、已退出登录、重连退避中——预期中的未连接，纯通知类直接丢弃，不打 error。
      // - 握手中（ws 对象在、connecting 为 true）：首屏打开会话时 mark_read 就落在这一窗口，同样是预期。
      // - socket 对象在、却既没连上也不在握手（onerror 之后 onclose 之前，或 store 与 socket 脱节）：中间态，
      //   这条帧被丢掉了，要能在控制台看见。
      if (!ws || connecting) return
      console.error('WebSocket 未连接，无法发送消息', message.type)
    },

    sendReliable: (message, dedupeKey) => {
      if (dedupeKey) {
        // 同一 key 只留最新一条（已读回执对同一会话发两次和发一次没区别），原位替换保序
        const existing = pendingReliable.findIndex((item) => item.key === dedupeKey)
        if (existing >= 0) {
          pendingReliable[existing] = { message, key: dedupeKey }
        } else {
          pendingReliable.push({ message, key: dedupeKey })
        }
      } else {
        pendingReliable.push({ message })
      }
      while (pendingReliable.length > MAX_PENDING_RELIABLE) {
        const dropped = pendingReliable.shift()
        console.warn(`WebSocket 待补发消息超过 ${MAX_PENDING_RELIABLE} 条，丢弃最旧的: ${dropped?.message.type}`)
      }
      const { ws, connected } = get()
      if (isWritable(ws, connected)) flushReliable(ws)
    },

    sendMarkRead: (targetType, targetId) => {
      // 已读回执必须送达：只清本地未读的话，下一次 unread_summary 推送会把角标打回来。
      get().sendReliable(
        {
          type: 'mark_read',
          target_type: targetType,
          target_id: targetId,
        },
        `mark_read:${targetType}:${targetId}`,
      )
    },

    registerHandler: <T>(type: string, handler: MessageHandler<T>) => {
      const handlers = get().messageHandlers
      if (!handlers.has(type)) {
        handlers.set(type, new Set())
      }
      handlers.get(type)!.add(handler as MessageHandler)
      set({ messageHandlers: new Map(handlers) })

      // 返回取消注册的函数
      return () => {
        get().unregisterHandler(type, handler as MessageHandler)
      }
    },

    unregisterHandler: (type: string, handler: MessageHandler) => {
      const handlers = get().messageHandlers
      const typeHandlers = handlers.get(type)
      if (typeHandlers) {
        typeHandlers.delete(handler)
        if (typeHandlers.size === 0) {
          handlers.delete(type)
        }
        set({ messageHandlers: new Map(handlers) })
      }
    },
  }
})

// 导出便捷 hooks
export const useWSConnection = () => {
  const { connected, connecting, reconnecting, error, connect, disconnect } = useWSStore()
  return { connected, connecting, reconnecting, error, connect, disconnect }
}

export const useWSMessageHandler = <T>(type: string, handler: MessageHandler<T>) => {
  const registerHandler = useWSStore(state => state.registerHandler)

  // 在 effect 外部注册以避免重复注册
  // 实际使用时应在 useEffect 中调用返回的注销函数
  return () => registerHandler<T>(type, handler)
}

/**
 * 会话结束时断开连接。
 *
 * 用 `disconnect()` 而不是把状态整体重置：这条连接是**用上一个账号的 token
 * 建立的**，只把 `ws` 字段设成 null 会留下一个仍在投递消息、仍在指数退避重连的
 * socket——`scheduleReconnect` 的失败分支自己又会调 `clearAuth()`，正是把这个
 * 回调挂上去的那条路径。`disconnect()` 会清定时器、递增 `activeWsId` 让旧回调
 * 全部失效、再关掉 socket。
 *
 * 不清 `messageHandlers`：它是各组件在 effect 里注册、卸载时自己注销的，
 * 与账号无关。
 */
registerSessionReset(() => {
  useWSStore.getState().disconnect()
})
