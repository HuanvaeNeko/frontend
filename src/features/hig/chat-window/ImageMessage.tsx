import { Download, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n/I18nProvider'
import { Glyph, HigPortal, IconButton, LiquidGlass, Text } from '../design'
import { type ChatMessage, resolvePreviewUrl } from './fileUtils'
import { useChatWindowText } from './text'

type PreviewState = { status: 'loading' } | { status: 'ready'; src: string } | { status: 'failed' }

interface ImageMessageProps {
  message: ChatMessage
  conversationType: 'friend' | 'group'
  /** 灯箱里的下载按钮（走 ChatWindowPane.handleDownload） */
  onDownload?: () => void
  /** 右键菜单「预览」每点一次 +1：作为打开灯箱的信号（缩略图加载完才会响应） */
  previewToken?: number
}

/**
 * 图片消息：气泡里直接放圆角缩略图（iMessage 风格，不再套内边距），
 * 点击打开全屏灯箱——用 LiquidGlass 做面板、Escape / 点遮罩关闭，关闭后焦点回到缩略图；灯箱右上有下载。
 * alt 固定用「图片」这个词（和旧版 / e2e 一致），不拿文件名当替代文本。
 */
export function ImageMessage({ message, conversationType, onDownload, previewToken = 0 }: ImageMessageProps) {
  const { t } = useI18n()
  const text = useChatWindowText()
  const [preview, setPreview] = useState<PreviewState>({ status: 'loading' })
  const [open, setOpen] = useState(false)
  const alt = t('chat.window.image')

  useEffect(() => {
    let alive = true
    setPreview({ status: 'loading' })
    resolvePreviewUrl(message, conversationType)
      .then((src) => {
        if (!alive) return
        setPreview(src ? { status: 'ready', src } : { status: 'failed' })
      })
      .catch(() => {
        if (alive) setPreview({ status: 'failed' })
      })
    return () => {
      alive = false
    }
  }, [message, conversationType])

  // 右键菜单「预览」：缩略图已经加载好就直接开灯箱
  useEffect(() => {
    if (previewToken > 0 && preview.status === 'ready') setOpen(true)
  }, [previewToken, preview.status])

  if (preview.status === 'loading') {
    return (
      <div
        role="img"
        aria-label={alt}
        className="animate-pulse rounded-[var(--r-bubble)] bg-[var(--fill-secondary)]"
        style={{ width: 160, height: 120 }}
      />
    )
  }

  if (preview.status === 'failed') {
    return (
      <Text variant="callout" tone="secondary">
        {t('filePreview.imageLoadFailed')}
      </Text>
    )
  }

  return (
    <>
      <button
        type="button"
        className="block cursor-zoom-in overflow-hidden rounded-[var(--r-bubble)] border-0 bg-transparent p-0"
        aria-label={`${text.openImage}: ${message.message_content}`}
        onClick={() => setOpen(true)}
      >
        <img
          src={preview.src}
          alt={alt}
          loading="lazy"
          draggable={false}
          className="block max-h-[240px] max-w-[240px] w-full object-cover"
        />
      </button>
      {open ? <ImageLightbox src={preview.src} alt={alt} onClose={() => setOpen(false)} onDownload={onDownload} /> : null}
    </>
  )
}

interface ImageLightboxProps {
  src: string
  alt: string
  onClose: () => void
  onDownload?: () => void
}

function ImageLightbox({ src, alt, onClose, onDownload }: ImageLightboxProps) {
  const { t } = useI18n()
  const text = useChatWindowText()
  const closeRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.querySelector<HTMLElement>('[data-testid="image-lightbox-close"]')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [onClose])

  return (
    <HigPortal>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 点遮罩关闭；键盘走 Escape（和 design/Sheet 一致） */}
      <div
        className="hig-overlay"
        data-testid="image-lightbox"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        <LiquidGlass as="div" radius={28} className="relative flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-label={alt}>
          <img src={src} alt={alt} draggable={false} className="block min-h-0 object-contain" style={{ maxWidth: '90vw', maxHeight: '90vh' }} />
          <div ref={closeRef} className="absolute right-3 top-3 flex gap-2">
            {onDownload ? (
              <IconButton variant="glass" label={t('chat.window.download')} data-testid="image-lightbox-download" onClick={onDownload}>
                <Glyph icon={Download} />
              </IconButton>
            ) : null}
            <IconButton variant="glass" label={text.close} data-testid="image-lightbox-close" onClick={onClose}>
              <Glyph icon={X} />
            </IconButton>
          </div>
        </LiquidGlass>
      </div>
    </HigPortal>
  )
}
