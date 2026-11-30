import { CircleAlert, Copy, Download, Eye, Trash2, Undo2 } from 'lucide-react'
import { type CSSProperties, useState } from 'react'
import { formatMessageTime } from '@/features/chat/lib/formatMessageTime'
import { useI18n } from '@/i18n/I18nProvider'
import { useRowMenuTrigger } from '../chat-list/rowMenu'
import { Glyph, Menu, type MenuItem, Text } from '../design'
import { UiSpinner } from '../framework/panes'
import { UserAvatar } from '../framework/UserAvatar'
import type { ChatMessage } from './fileUtils'
import { MEDIA_TYPES, MessageContent, PANEL_TYPES } from './MessageContent'
import { hasFile, isLocalMessage, withinRecallWindow } from './messageActions'
import { useChatWindowText } from './text'

export type LocalMessageStatus = 'sending' | 'failed'

interface MessageBubbleProps {
  message: ChatMessage
  isOwn: boolean
  conversationType: 'friend' | 'group'
  /** 群聊里连续同一个人的消息只在第一条旁边显示头像和名字 */
  showSender: boolean
  /** 同一人连着发的一串只在最后一条旁边显示时间；发送中 / 失败状态不受它影响 */
  showTime?: boolean
  status?: LocalMessageStatus
  onRetry?: (message: ChatMessage) => void
  onDownload: (message: ChatMessage) => void
  /** 右键菜单「复制」 */
  onCopy?: (content: string) => void
  /** 右键菜单「撤回」（菜单只在自己发出、2 分钟内的消息上出现） */
  onRecall?: (message: ChatMessage) => void
  /** 右键菜单「删除」（确认框由外层负责） */
  onDelete?: (message: ChatMessage) => void
}

const RUN_GAP_MS = 5 * 60 * 1000

/** 两条消息是否算「同一个人连着说」：同发送者、间隔 5 分钟以内（用来决定是否重复显示头像/名字） */
export function isSameRun(prev: ChatMessage | undefined, next: ChatMessage): boolean {
  if (!prev || prev.sender_id !== next.sender_id) return false
  const gap = new Date(next.send_time).getTime() - new Date(prev.send_time).getTime()
  return Number.isFinite(gap) && gap >= 0 && gap < RUN_GAP_MS
}

/** iMessage 的时间字号：气泡外 11px、行高 16px（hig.css 不在 Tailwind 的 layer 里，工具类盖不过它，所以走内联样式） */
const META_TEXT: CSSProperties = { fontSize: 11, lineHeight: '16px' }
/** 宽度上限交给外层列（78%），气泡自己只受列宽约束 */
const BUBBLE_STYLE: CSSProperties = { maxWidth: '100%' }
/** Menu 的锚点 span 包着气泡：像气泡一样只占内容宽度，但不比列宽 */
const BUBBLE_ANCHOR: CSSProperties = { display: 'flex', maxWidth: '100%', minWidth: 0 }

/**
 * 单条消息行（iMessage 风格）：
 * 自己发的靠右、系统蓝气泡；对方靠左、灰色气泡，头像在左下角；群聊第一行带发送者名字。
 * 时间 / 发送中 / 失败重试贴在气泡外侧底部。卡片 / 邀请 / 群名片用中性气泡（里面有按钮表单，不染蓝）；
 * 图片 / 视频不加底色和内边距，媒体本身就是气泡。系统提示与撤回提示居中一行灰字。
 *
 * 气泡同时是上下文菜单的触发器（右键 / 长按 / ContextMenu 键，同会话列表的行）：复制、下载、预览、撤回、删除。
 */
export function MessageBubble({ message, isOwn, conversationType, showSender, showTime = true, status, onRetry, onDownload, onCopy, onRecall, onDelete }: MessageBubbleProps) {
  const { t } = useI18n()
  const text = useChatWindowText()
  const type = String(message.message_type)
  const time = formatMessageTime(message.send_time)
  // hook 必须在下面的提前返回之前：同一条消息会被原地改成「已撤回」，hook 数量不能变
  const rowMenu = useRowMenuTrigger()
  // 右键菜单「预览」：图片开灯箱、视频开始播放。用递增的 token 通知子组件（同一条消息可以反复预览）
  const [previewToken, setPreviewToken] = useState(0)

  if (type === 'system') {
    return (
      <div className="flex justify-center py-1" data-testid="system-message" role="note">
        <span className="rounded-full px-2.5 py-0.5" style={{ background: 'var(--fill-secondary)' }}>
          <Text variant="caption" tone="secondary">
            {message.message_content}
          </Text>
        </span>
      </div>
    )
  }

  if (message.is_recalled) {
    return (
      <div className="flex justify-center py-1" data-testid="recalled-message">
        <Text variant="caption" tone="secondary">
          {isOwn ? t('chat.window.youRecalled') : t('chat.window.someoneRecalled', { name: message.sender_nickname || message.sender_id })}
        </Text>
      </div>
    )
  }

  const isPanel = PANEL_TYPES.has(type)
  const isMedia = MEDIA_TYPES.has(type)
  const senderName = message.sender_nickname ?? null
  const withFile = hasFile(message)
  const canRecall = isOwn && !status && !isLocalMessage(message) && withinRecallWindow(message.send_time)

  const items: MenuItem[] = []
  if (type === 'text' && message.message_content) {
    items.push({ id: 'copy', label: t('chat.window.copy'), icon: <Glyph icon={Copy} size={17} /> })
  }
  if (withFile) {
    items.push({ id: 'download', label: t('chat.window.download'), icon: <Glyph icon={Download} size={17} /> })
  }
  if (isMedia && withFile) {
    items.push({ id: 'preview', label: t('chat.window.preview'), icon: <Glyph icon={Eye} size={17} /> })
  }
  if (canRecall) {
    items.push({ id: 'recall', label: t('chat.window.recall'), icon: <Glyph icon={Undo2} size={17} /> })
  }
  items.push({ id: 'delete', label: t('chat.window.delete'), icon: <Glyph icon={Trash2} size={17} />, destructive: true, separatorBefore: items.length > 0 })

  const handleSelect = (id: string) => {
    if (id === 'copy') onCopy?.(message.message_content)
    else if (id === 'download') onDownload(message)
    else if (id === 'preview') setPreviewToken((n) => n + 1)
    else if (id === 'recall') onRecall?.(message)
    else if (id === 'delete') onDelete?.(message)
  }

  const content = (
    <MessageContent message={message} isOwn={isOwn} conversationType={conversationType} onDownload={onDownload} previewToken={previewToken} />
  )

  return (
    <div
      className={`flex gap-2 ${isOwn ? 'justify-end' : 'justify-start'}`}
      data-testid="message-row"
      data-sender={isOwn ? 'self' : 'other'}
      data-message-uuid={message.message_uuid}
    >
      {!isOwn ? (
        <div className="w-7 shrink-0 self-end" style={{ visibility: showSender ? 'visible' : 'hidden' }}>
          <UserAvatar name={senderName || message.sender_id} src={message.sender_avatar_url ?? undefined} size={28} />
        </div>
      ) : null}
      {/* 列撑满可用宽度再限到 78%：这样气泡（行内样式把 .hig-bubble 的 72% 放开到 100%）有确定的参照，不会因为「气泡 + 时间」的 shrink-to-fit 宽度被反复折行 */}
      <div className={`flex min-w-0 max-w-[min(78%,480px)] flex-1 flex-col gap-1 ${isOwn ? 'items-end' : 'items-start'}`}>
        {!isOwn && conversationType === 'group' && showSender ? (
          <span className="hig-truncate px-0.5" data-testid="sender-name">
            <Text variant="footnote" tone="secondary">
              {senderName || message.sender_id}
            </Text>
          </span>
        ) : null}
        <div className={`flex items-end gap-1.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
          <Menu items={items} onSelect={handleSelect} anchorStyle={BUBBLE_ANCHOR}>
            {({ toggle, triggerProps }) =>
              isMedia ? (
                <div
                  className="min-w-0 cursor-default overflow-hidden rounded-[var(--r-bubble)]"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: 右键菜单的键盘入口（ContextMenu / Shift+F10）要求触发器可聚焦，和会话列表的行一致
                  tabIndex={0}
                  data-testid="message-bubble"
                  {...triggerProps}
                  {...rowMenu(toggle)}
                >
                  {content}
                </div>
              ) : (
                <div
                  className="hig-bubble"
                  style={BUBBLE_STYLE}
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: 右键菜单的键盘入口（ContextMenu / Shift+F10）要求触发器可聚焦，和会话列表的行一致
                  tabIndex={0}
                  data-own={isOwn && !isPanel ? 'true' : undefined}
                  data-panel={isPanel ? 'true' : undefined}
                  data-testid="message-bubble"
                  {...triggerProps}
                  {...rowMenu(toggle)}
                >
                  {content}
                </div>
              )
            }
          </Menu>
          {showTime || status ? (
            <div className="flex shrink-0 items-center gap-1 pb-0.5" data-testid="message-meta">
              {showTime && time ? (
                <Text variant="caption" tone="secondary" style={META_TEXT}>
                  {time}
                </Text>
              ) : null}
              {status === 'sending' ? (
                <span className="flex items-center gap-1">
                  <UiSpinner size={14} />
                  <Text variant="caption" tone="secondary" style={META_TEXT}>
                    {text.sending}
                  </Text>
                </span>
              ) : null}
              {status === 'failed' ? (
                <button
                  type="button"
                  className="flex items-center gap-1 border-0 bg-transparent p-0 font-semibold"
                  style={{ color: 'var(--sys-red)' }}
                  title={text.sendFailed}
                  aria-label={text.retry}
                  data-testid="retry-send"
                  onClick={() => onRetry?.(message)}
                >
                  <Glyph icon={CircleAlert} size={17} filled />
                  <span style={META_TEXT}>{text.retry}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
