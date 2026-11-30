import { ArrowUp, File, Film, Image, Paperclip, WifiOff, X } from 'lucide-react'
import { type ChangeEvent, type ClipboardEvent, type CSSProperties, type KeyboardEvent, type Ref, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { formatFileSize } from '@/api/storage'
import { useShellFold } from '@/components/shell/useShellFold'
import { useI18n } from '@/i18n/I18nProvider'
import { Glyph, IconButton, LiquidGlass, Text } from '../design'
import { ComposerPopover } from './ComposerPopover'
import { EmojiPopover } from './EmojiPopover'
import { interpolate, useChatWindowText } from './text'

const MAX_COMPOSER_HEIGHT = 160
const MIN_COMPOSER_HEIGHT = 36
/** textarea 在玻璃栏里只要文字本身：去掉 .hig-field 的底色、焦点环和内边距（hig-* 规则不在 @layer 里，只能用行内样式盖） */
const FIELD_STYLE: CSSProperties = { background: 'transparent', boxShadow: 'none', padding: '6px 8px', minHeight: MIN_COMPOSER_HEIGHT }

interface ChatComposerProps {
  disabled?: boolean
  wsConnected: boolean
  sending: boolean
  /** 上传进度 0–100（多文件时按整批聚合）；不在上传时为 null */
  uploadProgress: number | null
  onSendText: (text: string) => Promise<boolean> | boolean
  /** 发送附件；返回没发出去的文件（留在 chips 里），不返回值视为全部成功 */
  onSendFiles: (files: File[]) => File[] | Promise<File[]>
  ref?: Ref<ChatComposerHandle>
}

/** 外层（ChatWindowPane）把拖进窗口的文件交给输入栏：和选择 / 粘贴一样先变成 chips，等用户点发送 */
export interface ChatComposerHandle {
  addFiles: (files: File[]) => void
}

type AttachKind = 'image' | 'video' | 'file'

const ATTACH_ITEMS: Array<{ id: AttachKind; labelKey: 'attachImage' | 'attachVideo' | 'attachFile'; icon: typeof Image }> = [
  { id: 'image', labelKey: 'attachImage', icon: Image },
  { id: 'video', labelKey: 'attachVideo', icon: Film },
  { id: 'file', labelKey: 'attachFile', icon: File },
]

/** 同一个文件（名字 / 大小 / 修改时间都一样）重复选只算一次 */
const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`

function attachIcon(file: File) {
  if (file.type.startsWith('image/')) return Image
  if (file.type.startsWith('video/')) return Film
  return File
}

/**
 * 输入栏——这一页的 Liquid Glass 主角：底部浮着一条玻璃胶囊，里面是附件 / 自动增高的输入框 / 表情 / 发送。
 * 发送逻辑、IME 组合守卫、上传进度全部照搬 Fluent 版；只是外观换成 iMessage 的输入条。
 * Enter 发送、Shift+Enter 换行；未连接 WebSocket 时按钮禁用并给提示。
 *
 * 和 Fluent 版的一处差别：选择 / 粘贴 / 拖进来的文件不再立刻上传，先列在玻璃栏上方的 chips 里
 * （可逐个移除），点发送才走 onSendFiles；没发出去的文件留在 chips 里。
 */
export function ChatComposer({ disabled, wsConnected, sending, uploadProgress, onSendText, onSendFiles, ref }: ChatComposerProps) {
  const { t } = useI18n()
  const text = useChatWindowText()
  const fold = useShellFold()
  const [value, setValue] = useState('')
  const [attachOpen, setAttachOpen] = useState(false)
  const [attachments, setAttachments] = useState<File[]>([])
  const [sendingFiles, setSendingFiles] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const composingRef = useRef(false)
  const attachRef = useRef<HTMLSpanElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 自动增高：先归零量一次 scrollHeight，再夹在 [MIN, MAX] 之间；happy-dom 不做布局（scrollHeight 0）就交回 CSS。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只需要在文字变化时重新量高
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const next = Math.min(Math.max(el.scrollHeight, MIN_COMPOSER_HEIGHT), MAX_COMPOSER_HEIGHT)
    if (el.scrollHeight > 0) el.style.height = `${next}px`
    else el.style.height = ''
  }, [value])

  const hasAttachments = attachments.length > 0
  const uploading = uploadProgress !== null
  // 有附件也能发；正在传一批的时候不再接下一批
  const canSend = !disabled && wsConnected && !sending && !sendingFiles && (value.trim().length > 0 || (hasAttachments && !uploading))

  const addFiles = useCallback((incoming: File[]) => {
    if (incoming.length === 0) return
    setAttachments((prev) => {
      const seen = new Set(prev.map(fileKey))
      return [...prev, ...incoming.filter((file) => {
        const key = fileKey(file)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })]
    })
  }, [])

  useImperativeHandle(ref, () => ({ addFiles }), [addFiles])

  const submit = async () => {
    const content = value.trim()
    if (!canSend) return
    if (hasAttachments) {
      setSendingFiles(true)
      try {
        // 文件先发（上传 + 发消息），没发出去的留在 chips 里；输入框里的文字随后再发，顺序和用户看到的一致
        const failed = await onSendFiles(attachments)
        setAttachments(Array.isArray(failed) ? failed : [])
      } finally {
        setSendingFiles(false)
      }
    }
    if (!content) return
    // 消息乐观上屏的同时就清空输入框：慢网络下等发送结果期间用户接着打的字，
    // 不能跟着上一条一起被清掉。没排进发送队列（没有会话 / 上一条还在发）时把文字放回去，
    // 前提是用户这期间没有输入别的内容。
    setValue('')
    if (textareaRef.current) textareaRef.current.style.height = ''
    const ok = await onSendText(content)
    if (ok === false) setValue((current) => (current.trim() ? current : content))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (composingRef.current || event.nativeEvent.isComposing) return
    event.preventDefault()
    void submit()
  }

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const next = value.slice(0, start) + emoji + value.slice(end)
    setValue(next)
    const caret = start + emoji.length
    requestAnimationFrame(() => {
      if (!textareaRef.current) return
      textareaRef.current.focus()
      textareaRef.current.setSelectionRange(caret, caret)
    })
  }

  const pickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    addFiles(files)
  }

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files)
    if (files.length === 0) return
    event.preventDefault()
    addFiles(files)
  }

  const clickInput = (kind: AttachKind) => {
    setAttachOpen(false)
    if (kind === 'image') imageInputRef.current?.click()
    if (kind === 'video') videoInputRef.current?.click()
    if (kind === 'file') fileInputRef.current?.click()
  }

  return (
    <div
      data-testid="composer"
      className="pointer-events-auto relative z-10 shrink-0 px-3 pt-2"
      style={{ paddingBottom: fold === 'phone' ? 'calc(var(--hig-tabbar-inset, 84px) + env(safe-area-inset-bottom))' : 'var(--sp-3)' }}
    >
      {wsConnected ? null : (
        <div data-testid="composer-offline" className="mb-1 flex items-center justify-center gap-1">
          <Glyph icon={WifiOff} size={17} />
          <Text variant="footnote" tone="secondary">
            {text.notConnected}
          </Text>
        </div>
      )}
      {uploadProgress !== null ? (
        <div data-testid="upload-progress" className="mb-1 flex items-center gap-2 rounded-full px-3 py-1" style={{ background: 'var(--fill-secondary)' }} aria-live="polite">
          <Text variant="caption" tone="secondary" className="shrink-0">
            {interpolate(text.uploading, { p: Math.round(uploadProgress) })}
          </Text>
          <div className="h-1 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--fill)' }}>
            <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, uploadProgress))}%`, background: 'var(--tint)' }} />
          </div>
        </div>
      ) : null}
      {hasAttachments ? (
        // 待发送的附件 chips：图标按 MIME 分图片 / 视频 / 文件，名字可截断、大小、移除；上传中不许移除
        <div data-testid="composer-attachments" className="mb-1 flex flex-wrap gap-1.5">
          {attachments.map((file) => (
            <span
              key={fileKey(file)}
              data-testid={`composer-attachment-${file.name}`}
              className="flex max-w-[min(260px,70vw)] items-center gap-1.5 rounded-full ps-2.5 pe-1"
              style={{ background: 'var(--fill-secondary)' }}
            >
              <Glyph icon={attachIcon(file)} size={17} />
              <span className="hig-truncate" title={file.name}>
                {file.name}
              </span>
              <Text variant="caption" tone="secondary" className="shrink-0">
                {formatFileSize(file.size)}
              </Text>
              <IconButton label={text.removeAttachment} data-testid={`composer-attachment-remove-${file.name}`} disabled={sendingFiles} onClick={() => setAttachments((prev) => prev.filter((f) => f !== file))}>
                <Glyph icon={X} size={17} />
              </IconButton>
            </span>
          ))}
        </div>
      ) : null}
      <LiquidGlass className="flex items-end gap-1 p-1.5" data-testid="composer-bar">
        <span ref={attachRef} className="inline-flex">
          <IconButton label={text.attach} data-testid="attach-button" aria-haspopup="menu" aria-expanded={attachOpen} onClick={() => setAttachOpen((v) => !v)}>
            <Glyph icon={Paperclip} />
          </IconButton>
        </span>
        <ComposerPopover
          open={attachOpen}
          onClose={() => setAttachOpen(false)}
          anchorRef={attachRef}
          role="menu"
          aria-label={text.attach}
          testId="attach-menu"
          className="hig-menu"
        >
          {ATTACH_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="hig-menu-item"
              onClick={() => clickInput(item.id)}
            >
              <span aria-hidden="true">
                <Glyph icon={item.icon} size={17} />
              </span>
              <span data-testid={`attach-${item.id}`}>{text[item.labelKey]}</span>
            </button>
          ))}
        </ComposerPopover>

        {/* 玻璃栏本身就是输入框：textarea 透明、不画 .hig-field 的底色和焦点环，不然玻璃上再叠一层灰底 */}
        <textarea
          ref={textareaRef}
          className="hig-field min-w-0 flex-1"
          style={FIELD_STYLE}
          rows={1}
          value={value}
          data-testid="composer-input"
          placeholder={text.inputPlaceholder}
          aria-label={text.inputPlaceholder}
          disabled={disabled}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => {
            composingRef.current = true
          }}
          onCompositionEnd={() => {
            composingRef.current = false
          }}
          onPaste={handlePaste}
        />

        <EmojiPopover onPick={insertEmoji} />

        <IconButton
          variant="prominent"
          label={t('chat.window.send')}
          title={t('chat.window.send')}
          data-testid="send-button"
          disabled={!canSend}
          style={{ opacity: canSend ? 1 : 0.45 }}
          onClick={() => void submit()}
        >
          <Glyph icon={ArrowUp} filled />
        </IconButton>
      </LiquidGlass>

        <input ref={imageInputRef} type="file" accept="image/*" multiple hidden data-testid="attach-image-input" onChange={pickFiles} />
        <input ref={videoInputRef} type="file" accept="video/*" multiple hidden data-testid="attach-video-input" onChange={pickFiles} />
        <input ref={fileInputRef} type="file" multiple hidden data-testid="attach-file-input" onChange={pickFiles} />
    </div>
  )
}
