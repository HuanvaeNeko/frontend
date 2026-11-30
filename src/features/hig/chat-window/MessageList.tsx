import { ArrowDown } from 'lucide-react'
import { formatDayDivider, isSameLocalDay } from '@/features/chat/lib/dayDivider'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DragEvent, UIEvent } from 'react'
import { useI18n } from '@/i18n/I18nProvider'
import { Button, Glyph, ScrollEdge, Text } from '../design'
import { UiSpinner } from '../framework/panes'
import type { ChatMessage } from './fileUtils'
import { isSameRun, MessageBubble, type LocalMessageStatus } from './MessageBubble'
import { useChatWindowText } from './text'

/** 距底部小于这个像素数就算「贴着底部」 */
export const BOTTOM_THRESHOLD = 120

export type { LocalMessageStatus }

interface MessageListProps {
  messages: ChatMessage[]
  currentUserId: string | null | undefined
  conversationType: 'friend' | 'group'
  /** 切换会话时用作重新初始化滚动状态的 key */
  conversationKey: string
  loading: boolean
  hasMore: boolean
  loadingMore: boolean
  statusOf: (message: ChatMessage) => LocalMessageStatus | undefined
  onRetry: (message: ChatMessage) => void
  onDownload: (message: ChatMessage) => void
  onLoadMore: () => void
  onSendFiles?: (files: File[]) => void
  /** 浮在列表底部的输入栏占的高度（CSS 长度）；列表底部留白 + 「N 条新消息」药丸的位置都按它算 */
  bottomInset?: string
}

interface Edges {
  key: string
  first?: string
  last?: string
}

/**
 * 消息滚动列表（iMessage 风格）。滚动粘底逻辑照搬旧 MessageList：
 * - 打开 / 切换会话时直接滚到底；
 * - 贴着底部时新消息到了自动跟随；用户往上翻的时候只累计「N 条新消息」药丸，点按钮再下去；
 * - 向上翻页（prepend）时按锚点保持视口位置不跳。
 * 底部叠一条 ScrollEdge：玻璃输入栏浮在列表下沿，滚过去的内容在它下面模糊淡出（HIG scroll edge）。
 * 输入栏是绝对定位盖在列表上的，所以列表底部要按 `bottomInset` 留白，最后一条消息才不会被盖住。
 */
const LOADING_BUBBLES = [
  { side: 'other', wide: true },
  { side: 'other', wide: false },
  { side: 'own', wide: false },
  { side: 'other', wide: false },
  { side: 'own', wide: true },
] as const

export function MessageList({
  messages,
  currentUserId,
  conversationType,
  conversationKey,
  loading,
  hasMore,
  loadingMore,
  statusOf,
  onRetry,
  onDownload,
  onLoadMore,
  onSendFiles,
  bottomInset = '70px',
}: MessageListProps) {
  const { t, locale } = useI18n()
  const text = useChatWindowText()
  const containerRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)
  const unseenCountRef = useRef(0)
  const [unseenCount, setUnseenCount] = useState(0)
  const prevEdgesRef = useRef<Edges>({ key: '' })
  const prependAnchorRef = useRef<{ height: number; top: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const dragDepthRef = useRef(0)

  const scrollToBottom = useCallback((smooth = false) => {
    const el = containerRef.current
    if (!el) return
    stickRef.current = true
    unseenCountRef.current = 0
    setUnseenCount(0)
    if (smooth && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    else el.scrollTop = el.scrollHeight
  }, [])

  const handleScroll = () => {
    const el = containerRef.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD
    if (atBottom) {
      stickRef.current = true
      if (unseenCountRef.current !== 0) {
        unseenCountRef.current = 0
        setUnseenCount(0)
      }
    } else {
      stickRef.current = false
    }
    // 拉到顶部 → 翻更早的一页；记下当前滚动高度 / 位置，prepend 后按差值还原视口
    if (el.scrollTop === 0 && hasMore && !loadingMore && messages.length > 0) {
      prependAnchorRef.current = { height: el.scrollHeight, top: el.scrollTop }
      onLoadMore()
    }
  }

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const prev = prevEdgesRef.current
    const first = messages[0]
    const last = messages[messages.length - 1]
    const isPrepend = prev.key === conversationKey && prev.first !== undefined && first !== undefined && first.message_uuid !== prev.first
    if (prev.key !== conversationKey) {
      stickRef.current = true
      unseenCountRef.current = 0
      setUnseenCount(0)
      el.scrollTop = el.scrollHeight
    } else if (isPrepend) {
      const anchor = prependAnchorRef.current
      prependAnchorRef.current = null
      if (anchor) el.scrollTop = el.scrollHeight - anchor.height + anchor.top
    } else if (last && prev.last === undefined) {
      el.scrollTop = el.scrollHeight
    } else if (last && prev.last && last.message_uuid !== prev.last) {
      // 尾部来了新消息：本来就在底部、或是自己发的，才跟到底；否则计入「N 条新消息」
      if (stickRef.current || last.sender_id === currentUserId) {
        stickRef.current = true
        unseenCountRef.current = 0
        setUnseenCount(0)
        el.scrollTop = el.scrollHeight
      } else {
        unseenCountRef.current += 1
        setUnseenCount(unseenCountRef.current)
      }
    }
    prevEdgesRef.current = { key: conversationKey, first: first?.message_uuid, last: last?.message_uuid }
  }, [messages, conversationKey, currentUserId])

  // 图片 / 视频加载完会把内容撑高，贴底时补一次跟随（load 事件不冒泡，用捕获阶段监听）
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onMediaLoad = () => {
      if (stickRef.current) el.scrollTop = el.scrollHeight
    }
    el.addEventListener('load', onMediaLoad, true)
    return () => el.removeEventListener('load', onMediaLoad, true)
  }, [])

  const handleJump = () => scrollToBottom(true)

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!onSendFiles) return
    event.preventDefault()
    dragDepthRef.current += 1
    setDragging(true)
  }
  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!onSendFiles) return
    event.preventDefault()
  }
  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!onSendFiles) return
    event.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragging(false)
  }
  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!onSendFiles) return
    event.preventDefault()
    dragDepthRef.current = 0
    setDragging(false)
    const files = Array.from(event.dataTransfer.files)
    if (files.length > 0) onSendFiles(files)
  }

  const handleScrollEvent = (_event: UIEvent<HTMLDivElement>) => handleScroll()

  return (
    <div className="relative min-h-0 flex-1" data-testid="message-list">
      <div
        ref={containerRef}
        className="h-full overflow-y-auto px-4 pt-3"
        style={{ paddingBottom: `calc(${bottomInset} + 12px)`, overscrollBehavior: 'contain' }}
        onScroll={handleScrollEvent}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        role="log"
        aria-label={text.messageList}
        data-testid="message-scroll-container"
      >
        <div className="flex flex-col gap-0.5">
          {hasMore ? (
            <div className="flex justify-center py-1">
              {loadingMore ? (
                <span className="flex items-center gap-2 py-1">
                  <UiSpinner size={14} />
                  <Text variant="footnote" tone="secondary">
                    {text.loadEarlier}
                  </Text>
                </span>
              ) : (
                <Button variant="plain" size="small" onClick={onLoadMore}>
                  {text.loadEarlier}
                </Button>
              )}
            </div>
          ) : null}
          {messages.map((message, index) => {
            const prev = messages[index - 1]
            const next = messages[index + 1]
            const isNewDay = !prev || !isSameLocalDay(prev.send_time, message.send_time)
            const isOwn = message.sender_id === currentUserId
            // 同一人连续发的一串消息只在最后一条旁边标时间（iMessage 的做法，列表不会被时间戳撑高）
            const showTime = !next || !isSameRun(message, next)
            return (
              <div key={message.message_uuid} className="flex flex-col gap-0.5">
                {isNewDay ? (
                  <div className="flex justify-center py-2" data-testid="day-divider">
                    <span className="rounded-full px-2.5 py-0.5" style={{ background: 'var(--fill-secondary)' }}>
                      <Text variant="caption" tone="secondary">
                        {formatDayDivider(message.send_time, undefined, locale)}
                      </Text>
                    </span>
                  </div>
                ) : null}
                <MessageBubble
                  message={message}
                  isOwn={isOwn}
                  conversationType={conversationType}
                  showSender={!isSameRun(prev, message)}
                  showTime={showTime}
                  status={statusOf(message)}
                  onRetry={onRetry}
                  onDownload={onDownload}
                />
              </div>
            )
          })}
          {messages.length === 0 && !loading ? (
            <div className="flex justify-center py-8" data-testid="empty-messages">
              <Text variant="callout" tone="secondary">
                {t('chat.window.noMessage')}
              </Text>
            </div>
          ) : null}
        </div>
      </div>
      <ScrollEdge edge="top" />
      <ScrollEdge edge="bottom" />
      {loading && messages.length === 0 ? (
        // 第一屏消息还没回来：按真实气泡的形状贴底画几条灰块，不盖住整个列表
        <div
          className="hig-boot-bubbles"
          data-testid="messages-loading"
          role="status"
          aria-label={t('chat.window.loading')}
          style={{ position: 'absolute', left: 0, right: 0, bottom: bottomInset, padding: '12px var(--layout-margin)' }}
        >
          {LOADING_BUBBLES.map((bubble) => (
            <span
              key={`${bubble.side}-${bubble.wide ? 'wide' : 'normal'}`}
              className={`hig-boot-bubble${bubble.side === 'own' ? ' hig-boot-bubble--own' : ''}${bubble.wide ? ' hig-boot-bubble--wide' : ''}`}
            />
          ))}
        </div>
      ) : null}
      {unseenCount > 0 ? (
        <div className="absolute left-1/2 z-10 -translate-x-1/2" style={{ bottom: `calc(${bottomInset} + 8px)` }}>
          <Button variant="glass" size="small" data-testid="new-messages-button" aria-label={t('chat.window.newMessagesBelow', { n: unseenCount })} onClick={handleJump}>
            <Glyph icon={ArrowDown} size={17} />
            {t('chat.window.newMessagesBelow', { n: unseenCount })}
          </Button>
        </div>
      ) : null}
      {dragging ? (
        <div
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          style={{ background: 'color-mix(in srgb, var(--tint) 12%, transparent)' }}
          data-testid="file-drop-overlay"
        >
          <div
            className="flex flex-col items-center gap-1 border-2 border-dashed px-6 py-4"
            style={{ borderColor: 'var(--tint)', background: 'var(--bg)', borderRadius: 'var(--r-popover)' }}
          >
            <Text variant="headline">{t('chat.window.dragUploadTitle')}</Text>
            <Text variant="footnote" tone="secondary">
              {text.dropHint}
            </Text>
          </div>
        </div>
      ) : null}
    </div>
  )
}
