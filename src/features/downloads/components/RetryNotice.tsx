import { Button, Glyph, Text } from '@/features/hig/design'
import { RELEASES_URL } from '@/lib/releases/endpoints'
import type { LatestRelease } from '@/lib/releases/types'
import { CloudOff, RefreshCw, TriangleExclamationPoint } from 'lucide-react'
import type { Translate } from './CopyButton'

interface RetryNoticeProps {
  release: LatestRelease
  /** stale 提示里的时间（已按 locale 格式化） */
  fetchedAtText: string
  retrying: boolean
  onRetry: () => void
  t: Translate
}

/**
 * 版本信息不是刚从 GitHub 拿的时顶上的提示条：
 * - `cache`：显示「更新于 {time}」+ 重试；
 * - `fallback`：显示「暂时拿不到」+ 重试 + 去 GitHub 看发布页的链接。
 * 重试失败时这块原样留着，按钮恢复可点。
 */
export function RetryNotice({ release, fetchedAtText, retrying, onRetry, t }: RetryNoticeProps) {
  if (release.source === 'github') return null
  const stale = release.source === 'cache'
  const htmlUrl = release.htmlUrl || RELEASES_URL

  return (
    <div className="dl-notice" role="status" data-kind={stale ? 'cache' : 'fallback'}>
      <span className="dl-notice-icon" aria-hidden="true">
        <Glyph icon={stale ? CloudOff : TriangleExclamationPoint} size={20} />
      </span>
      <div className="dl-notice-text">
        <Text as="div" variant="callout">
          {stale ? t('downloads.stale', { time: fetchedAtText }) : t('downloads.unavailable')}
        </Text>
        {stale ? null : (
          <a href={htmlUrl} target="_blank" rel="noreferrer" className="dl-link">
            {t('downloads.releaseHistory')}
          </a>
        )}
      </div>
      <Button
        variant="gray"
        size="small"
        className="dl-retry-btn"
        onClick={onRetry}
        disabled={retrying}
        aria-busy={retrying}
      >
        <Glyph icon={RefreshCw} size={17} className={retrying ? 'dl-spin' : undefined} />
        {t('downloads.retry')}
      </Button>
    </div>
  )
}
