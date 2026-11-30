import { Download } from 'lucide-react'
import { useI18n } from '@/i18n/I18nProvider'
import { formatFileSize } from '@/api/storage'
import { Glyph, IconButton, Text } from '../design'
import { type ChatMessage, fileIconFor } from './fileUtils'

interface FileMessageCardProps {
  message: ChatMessage
  isOwn: boolean
  onDownload: (message: ChatMessage) => void
}

/**
 * 文件消息：气泡里嵌一张小卡片（iMessage 的文件附件）——按扩展名挑图标、文件名、大小、下载。
 * 自己发的卡片在蓝底上用半透明白，对方发的用中性填充，保证两边都读得清。
 */
export function FileMessageCard({ message, isOwn, onDownload }: FileMessageCardProps) {
  const { t } = useI18n()
  const Icon = fileIconFor(message.filename ?? message.message_content)
  const name = message.message_content || message.filename || t('chat.window.unnamedFile')
  const canDownload = Boolean(message.file_url || message.file_uuid)

  return (
    <div
      data-testid="file-message-card"
      data-owner={isOwn ? 'self' : 'other'}
      className="flex items-center gap-3 rounded-[14px] p-2 pe-2"
      style={{ background: isOwn ? 'rgba(255, 255, 255, 0.18)' : 'var(--fill-tertiary)' }}
    >
      <div
        data-testid="file-icon"
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]"
        style={{ background: isOwn ? 'rgba(255, 255, 255, 0.22)' : 'var(--fill-secondary)' }}
      >
        <Glyph icon={Icon} size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="hig-truncate" title={name}>
          {name}
        </div>
        {typeof message.file_size === 'number' ? (
          <Text variant="footnote" tone="secondary" style={isOwn ? { color: 'rgba(255, 255, 255, 0.78)' } : undefined}>
            {formatFileSize(message.file_size)}
          </Text>
        ) : null}
      </div>
      {canDownload ? (
        <IconButton
          label={t('chat.window.download')}
          style={isOwn ? { color: '#fff' } : undefined}
          onClick={() => onDownload(message)}
        >
          <Glyph icon={Download} size={17} />
        </IconButton>
      ) : null}
    </div>
  )
}
