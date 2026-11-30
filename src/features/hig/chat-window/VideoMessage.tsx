import { Download, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n/I18nProvider'
import { Glyph, IconButton, Text } from '../design'
import { type ChatMessage, resolvePreviewUrl } from './fileUtils'
import { useChatWindowText } from './text'

interface VideoMessageProps {
  message: ChatMessage
  conversationType: 'friend' | 'group'
  /** 卡片上的下载按钮（走 ChatWindowPane.handleDownload） */
  onDownload?: () => void
  /** 右键菜单「预览」每点一次 +1：作为开始播放的信号（地址解析完才会响应） */
  previewToken?: number
}

/**
 * 视频消息：圆角视频块当气泡，中央一枚玻璃播放键（iMessage 的视频气泡），
 * 点播放后交给原生 controls；右上角玻璃下载键，下方「打开视频」新窗口链接（同 Fluent 版）。
 */
export function VideoMessage({ message, conversationType, onDownload, previewToken = 0 }: VideoMessageProps) {
  const { t } = useI18n()
  const text = useChatWindowText()
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    let alive = true
    setFailed(false)
    setSrc(null)
    resolvePreviewUrl(message, conversationType)
      .then((url) => {
        if (!alive) return
        if (url) setSrc(url)
        else setFailed(true)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [message, conversationType])

  // 右键菜单「预览」：地址已经解析好就直接播
  useEffect(() => {
    if (previewToken > 0 && src) videoRef.current?.play().catch(() => setPlaying(false))
  }, [previewToken, src])

  if (failed) {
    return (
      <Text variant="callout" tone="secondary">
        {t('filePreview.videoLoadFailed')}
      </Text>
    )
  }

  if (!src) {
    return (
      <div
        role="img"
        aria-label={message.message_content}
        className="animate-pulse rounded-[var(--r-bubble)] bg-[var(--fill-secondary)]"
        style={{ width: 240, height: 135 }}
      />
    )
  }

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.play().catch(() => setPlaying(false))
    } else {
      video.pause()
    }
  }

  return (
    <div className="w-full max-w-[240px]">
      <div className="relative overflow-hidden rounded-[var(--r-bubble)]">
        {/* biome-ignore lint/a11y/useMediaCaption: 聊天视频是用户上传的裸文件，没有字幕轨道可挂 */}
        <video
          ref={videoRef}
          src={src}
          controls={playing}
          preload="metadata"
          onError={() => setFailed(true)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className="block max-h-[240px] w-full bg-black"
        />
        {playing ? null : (
          <div className="absolute inset-0 flex items-center justify-center">
            <IconButton variant="glass" size="large" label={text.play} data-testid="video-play" onClick={togglePlay}>
              <Glyph icon={Play} filled />
            </IconButton>
          </div>
        )}
        {onDownload ? (
          <div className="absolute right-1.5 top-1.5">
            <IconButton variant="glass" label={t('chat.window.download')} data-testid="video-download" onClick={onDownload}>
              <Glyph icon={Download} />
            </IconButton>
          </div>
        ) : null}
      </div>
      <div className="mt-1 flex items-center justify-end">
        <a href={src} target="_blank" rel="noopener noreferrer" className="hig-caption" style={{ color: 'var(--tint)' }} data-testid="video-open">
          {text.openVideo}
        </a>
      </div>
    </div>
  )
}
