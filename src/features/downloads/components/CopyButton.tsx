import { Button, Glyph } from '@/features/hig/design'
import { Check, Copy } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

/** 和 I18nProvider 里的 `t` 同形；子组件只拿函数，不各自再 useContext。 */
export type Translate = (key: string, params?: Record<string, string | number>) => string

const COPIED_RESET_MS = 2000

interface CopyButtonProps {
  /** 写进剪贴板的完整文本 */
  value: string
  copyLabel: string
  copiedLabel: string
  /** 固定不变的无障碍名称（视觉文案会从「复制」变成「已复制」，名称不该跟着跳） */
  ariaLabel: string
  children?: ReactNode
  className?: string
}

/**
 * 复制按钮：图标 + 文案，成功后短暂显示「已复制」，并用 aria-live 播报一次。
 * 剪贴板被拒（非安全上下文、权限）时静默保持原样，不弹错误。
 */
export function CopyButton({ value, copyLabel, copiedLabel, ariaLabel, children, className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(0)
  const liveId = useId()

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), COPIED_RESET_MS)
    } catch {
      setCopied(false)
    }
  }

  return (
    <span className={`dl-copy${className ? ` ${className}` : ''}`}>
      <Button
        variant="plain"
        size="regular"
        aria-label={ariaLabel}
        data-copied={copied ? 'true' : undefined}
        className="dl-copy-btn"
        onClick={onCopy}
      >
        <Glyph icon={copied ? Check : Copy} size={17} />
        <span className="dl-copy-text" aria-hidden="true">
          {copied ? copiedLabel : copyLabel}
        </span>
      </Button>
      <span id={liveId} className="dl-sr-only" aria-live="polite">
        {copied ? copiedLabel : ''}
      </span>
      {children}
    </span>
  )
}

/** 把 `sha256:abcd…` 缩成前 12 位十六进制 + 省略号，完整值放 title 里悬停可见。 */
export function shortDigest(digest: string): string {
  return `${digest.replace(/^sha256:/i, '').slice(0, 12)}…`
}

interface ChecksumCopyProps {
  /** 完整摘要，形如 `sha256:<hex>` */
  digest: string
  copyLabel: string
  copiedLabel: string
  /** 只进 aria-label（「复制 SHA-256」），可见的行标签由外层 dt 负责 */
  checksumLabel: string
}

export function ChecksumCopy({ digest, copyLabel, copiedLabel, checksumLabel }: ChecksumCopyProps) {
  return (
    <span className="dl-checksum">
      <code className="dl-mono dl-checksum-value" title={digest}>
        {shortDigest(digest)}
      </code>
      <CopyButton
        value={digest}
        copyLabel={copyLabel}
        copiedLabel={copiedLabel}
        ariaLabel={`${copyLabel} ${checksumLabel}`}
      />
    </span>
  )
}
