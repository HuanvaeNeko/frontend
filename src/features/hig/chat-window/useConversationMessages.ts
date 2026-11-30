import { useCallback, useEffect, useRef, useState } from 'react'
import { groupMessagesApi } from '@/features/chat/api/groupMessages'
import { messagesApi } from '@/features/chat/api/messages'
import { setActiveChat } from '@/features/chat/hooks/useRealtimeMessages'
import { type Conversation, useChatStore } from '@/features/chat/store/chatStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useUiToast } from '../framework/toast'
import type { ChatMessage } from './fileUtils'

const PAGE_SIZE = 50

export interface ConversationMessages {
  messages: ChatMessage[]
  /** 首屏加载中 */
  loading: boolean
  /** 向上翻页中 */
  loadingMore: boolean
  /** 首屏拉取失败的提示（null = 没失败）；列表据此显示内联重试而不是空态 */
  error: string | null
  hasMore: boolean
  /** `type:id`，切换会话时列表据此重置滚动状态 */
  convKey: string | null
  loadMore: () => Promise<void>
  /** 秒传 / 后端代插消息后重新拉一遍（同旧 ChatWindow） */
  reload: () => Promise<void>
}

/**
 * 会话消息的加载 / 翻页 / 活跃会话标记，逻辑照搬旧 ChatWindow：
 * - 换会话：先清空旧消息（显示加载态，而不是挂着别人的聊天记录），`setActiveChat` 顺带把未读清掉；
 * - 加载用递增序号 `loadSeqRef` 防竞态：上一个会话还在途的响应回来时序号对不上，直接丢弃；
 * - 翻页不换号：期间切了会话，号会被新会话的加载换掉，这一页随之作废；
 * - 卸载时 `setActiveChat(null)`，否则 WS 还会往这个已卸载窗口里塞消息。
 */
export function useConversationMessages(conversation: Conversation | null): ConversationMessages {
  const { t } = useI18n()
  const toast = useUiToast()
  const messages = useChatStore((s) => s.messages) as ChatMessage[]
  const setMessages = useChatStore((s) => s.setMessages)
  const prependMessages = useChatStore((s) => s.prependMessages)
  const loadSeqRef = useRef(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const convKey = conversation ? `${conversation.type}:${conversation.id}` : null
  // 回调里一律读 ref：selectedConversation 的对象引用会变，但 key 不变时不该重拉
  const conversationRef = useRef(conversation)
  conversationRef.current = conversation
  // useUiToast() 每次渲染都返回新对象；t 虽然按 locale 记忆化，但也没必要让 loadMessages 跟着变。
  // 两者都走 ref，loadMessages 只依赖稳定的 setMessages，下面的 effect 才不会每轮重跑（否则 setMessages([]) 会死循环）。
  const toastRef = useRef(toast)
  toastRef.current = toast
  const tRef = useRef(t)
  tRef.current = t

  const loadMessages = useCallback(async () => {
    const target = conversationRef.current
    if (!target) return
    // 不用 `loading` 早退：它可能是上一个会话还在途的那次加载，挡掉的是当前会话
    const seq = ++loadSeqRef.current
    setLoading(true)
    setError(null)
    try {
      const response =
        target.type === 'friend' ? await messagesApi.getMessages(target.id, undefined, PAGE_SIZE) : await groupMessagesApi.getMessages(target.id, undefined, PAGE_SIZE)
      if (seq !== loadSeqRef.current) return
      setMessages(response.messages as unknown as ChatMessage[])
      setHasMore(response.has_more)
    } catch (error) {
      if (seq !== loadSeqRef.current) return
      console.error('Failed to load messages:', error)
      // 只弹 toast 的话列表会落到「暂无消息」，所以把失败原因也存下来给列表内联重试用
      setError(error instanceof Error ? error.message : tRef.current('chat.window.loadFailed'))
      toastRef.current.error(tRef.current('chat.window.error'), tRef.current('chat.window.loadFailed'))
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }, [setMessages])

  // biome-ignore lint/correctness/useExhaustiveDependencies: convKey 是触发时机——selectedConversation 的对象引用会变，但 key 不变时不该重拉
  useEffect(() => {
    const target = conversationRef.current
    setMessages([])
    setHasMore(true)
    setError(null)
    if (!target) {
      loadSeqRef.current++
      setActiveChat(null, null)
      return
    }
    setActiveChat(target.type, target.id)
    void loadMessages()
  }, [convKey, loadMessages, setMessages])

  // 卸载时清掉活跃会话
  useEffect(
    () => () => {
      loadSeqRef.current++
      setActiveChat(null, null)
    },
    [],
  )

  const loadMore = useCallback(async () => {
    const target = conversationRef.current
    const current = useChatStore.getState().messages as ChatMessage[]
    if (!target || loading || loadingMore || !hasMore || current.length === 0) return
    const seq = loadSeqRef.current
    setLoadingMore(true)
    try {
      const oldestTime = current[0].send_time
      const response =
        target.type === 'friend'
          ? await messagesApi.getMessages(target.id, oldestTime, PAGE_SIZE)
          : await groupMessagesApi.getMessages(target.id, oldestTime, PAGE_SIZE)
      if (seq !== loadSeqRef.current) return
      prependMessages(response.messages as unknown as ChatMessage[])
      setHasMore(response.has_more)
    } catch (error) {
      console.error('Failed to load more messages:', error)
    } finally {
      if (seq === loadSeqRef.current) setLoadingMore(false)
    }
  }, [loading, loadingMore, hasMore, prependMessages])

  return { messages, loading, loadingMore, hasMore, error, convKey, loadMore, reload: loadMessages }
}
