import { useI18n } from '@/i18n/I18nProvider'
import { Text } from '../design'
import { CardMessageView } from './CardMessageView'
import { FileMessageCard } from './FileMessageCard'
import type { ChatMessage } from './fileUtils'
import { ImageMessage } from './ImageMessage'
import { GroupCardView, MeetingInviteView } from './SpecialMessageView'
import { MessageMarkdown } from './LazyMarkdown'
import { VideoMessage } from './VideoMessage'

interface MessageContentProps {
  message: ChatMessage
  isOwn: boolean
  conversationType: 'friend' | 'group'
  onDownload: (message: ChatMessage) => void
  /** 右键菜单「预览」每点一次 +1：图片开灯箱、视频开始播放 */
  previewToken?: number
}

/**
 * 不套彩色气泡、改用中性面板承载的类型（里面有按钮 / 表格 / 输入框，放在品牌色底上会看不清）。
 * iMessage 里这类内容同样用灰色气泡，自己发的也不染蓝。
 */
export const PANEL_TYPES = new Set(['card', 'meeting_invite', 'group_card'])

/** 不套气泡内边距、直接把圆角媒体当气泡的类型 */
export const MEDIA_TYPES = new Set(['image', 'video'])

/**
 * 按消息类型分发渲染。文本走旧版同一个 Markdown 渲染器（GFM / 公式 / 代码高亮，样式覆盖在 chatWindow.css），
 * 但渲染器是按需加载的（LazyMarkdown）：纯文本消息不加载，有语法的消息水合前先按纯文本画；
 * 图片 / 视频 / 文件 / 卡片 / 会议邀请 / 群名片之外一律显示「不支持的消息类型」；
 * 系统提示与撤回提示在 MessageBubble 那层就分流了。
 */
export function MessageContent({ message, isOwn, conversationType, onDownload, previewToken = 0 }: MessageContentProps) {
  const { t } = useI18n()
  const type = String(message.message_type)

  switch (type) {
    case 'text':
      return <MessageMarkdown text={message.message_content} />
    case 'image':
      return <ImageMessage message={message} conversationType={conversationType} onDownload={onDownload && (() => onDownload(message))} previewToken={previewToken} />
    case 'video':
      return <VideoMessage message={message} conversationType={conversationType} onDownload={onDownload && (() => onDownload(message))} previewToken={previewToken} />
    case 'file':
      return <FileMessageCard message={message} isOwn={isOwn} onDownload={onDownload} />
    case 'card':
      return <CardMessageView messageUuid={message.message_uuid} content={message.message_content} />
    case 'meeting_invite':
      return <MeetingInviteView content={message.message_content} isOwn={isOwn} />
    case 'group_card':
      return <GroupCardView content={message.message_content} isOwn={isOwn} />
    default:
      return <Text variant="callout" tone="secondary">
        {t('chat.window.unsupportedMessageType')}
      </Text>
  }
}
