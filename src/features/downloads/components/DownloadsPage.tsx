import AppLink from '@/components/common/AppLink'
import { Glyph, Text } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import type { AppLocale } from '@/i18n/messages'
import { RELEASES_URL } from '@/lib/releases/endpoints'
import { assetsFor, primaryAsset } from '@/lib/releases/normalize'
import {
  MIRROR_STORAGE_KEY,
  defaultMirrorForLocale,
  mirrorById,
  withMirror,
  type Mirror,
} from '@/lib/releases/mirrors'
import type { LatestRelease, ReleaseAsset } from '@/lib/releases/types'
import { ROUTES } from '@/lib/routes'
import { ChevronLeft, Globe } from 'lucide-react'
import { useCallback, useEffect, useId, useState } from 'react'
import { useLoaderData } from 'react-router'
import { MoreFormats, RecommendedCard } from './AssetCards'
import type { Translate } from './CopyButton'
import { DownloadsRoot } from './DownloadsRoot'
import { InstallNotes } from './InstallNotes'
import { MirrorToggle } from './MirrorToggle'
import { PlatformTabs, tabForPlatform, tabId, type DownloadTab } from './PlatformTabs'
import { QrCode } from './QrCode'
import { RetryNotice } from './RetryNotice'
// 放在 @/features/hig/design（它引了 hig.css）之后，同优先级的覆盖才轮得到这里
import './downloads.css'

/* ---------- 日期 ---------- */

const DATE_OPTIONS: Record<AppLocale, Intl.DateTimeFormatOptions> = {
  'zh-CN': { year: 'numeric', month: 'long', day: 'numeric' }, // 2026年10月20日
  'en-US': { year: 'numeric', month: 'short', day: 'numeric' }, // Oct 20, 2026
}
const TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23', // 不用 hour12:false：个别 locale 午夜会吐 24:00
}

function formatInstant(
  iso: string | null | undefined,
  locale: AppLocale,
  options: Intl.DateTimeFormatOptions,
  timeZone: string | undefined,
): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date)
  } catch {
    return ''
  }
}

/**
 * 服务端不知道客户端时区：首帧两边都按 UTC 算（水合一致），挂载后再换成本地时区。
 * 只有发布时间刚好跨日时才会看到数字变一次。
 */
function useLocalInstant(
  iso: string | null | undefined,
  locale: AppLocale,
  options: Intl.DateTimeFormatOptions,
): string {
  const format = useCallback(
    (timeZone: string | undefined) => formatInstant(iso, locale, options, timeZone),
    [iso, locale, options],
  )
  const [text, setText] = useState(() => format('UTC'))
  useEffect(() => {
    setText(format(undefined))
  }, [format])
  return text
}

/* ---------- 下载源持久化 ---------- */

function readStoredMirror(): Mirror['id'] | null {
  try {
    const value = localStorage.getItem(MIRROR_STORAGE_KEY)
    return value === 'direct' || value === 'accelerated' ? value : null
  } catch {
    return null
  }
}

function writeStoredMirror(id: Mirror['id']): void {
  try {
    localStorage.setItem(MIRROR_STORAGE_KEY, id)
  } catch {
    // 隐私模式等场景写不进去：这次的选择仍留在内存里，刷新后回到默认
  }
}

/* ---------- 重试 ---------- */

type ReleaseSource = LatestRelease['source']
const RELEASE_SOURCES: readonly ReleaseSource[] = ['github', 'cache', 'fallback']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function coerceAsset(value: unknown): ReleaseAsset | null {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.url !== 'string') return null
  return {
    name: value.name,
    url: value.url,
    size: typeof value.size === 'number' ? value.size : 0,
    downloads: typeof value.downloads === 'number' ? value.downloads : 0,
    digest: typeof value.digest === 'string' ? value.digest : null,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : null,
  }
}

/** 只信自己人的 /api/releases/latest，但形状还是过一遍，别把垃圾塞进页面状态。 */
function coerceRelease(payload: unknown): LatestRelease {
  const data = isRecord(payload) && isRecord(payload.data) ? payload.data.release : undefined
  if (!isRecord(data) || typeof data.version !== 'string' || !Array.isArray(data.assets)) {
    throw new Error('malformed release payload')
  }
  const assets = data.assets.map(coerceAsset).filter((asset): asset is ReleaseAsset => asset !== null)
  const source = RELEASE_SOURCES.includes(data.source as ReleaseSource)
    ? (data.source as ReleaseSource)
    : 'github'
  return {
    tag: asString(data.tag),
    version: data.version,
    publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : null,
    htmlUrl: asString(data.htmlUrl),
    notes: asString(data.notes),
    assets,
    fetchedAt: asString(data.fetchedAt),
    source,
  }
}

async function fetchLatestRelease(): Promise<LatestRelease> {
  const response = await fetch('/api/releases/latest', { cache: 'no-store', headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return coerceRelease(await response.json())
}

/* ---------- 子区块 ---------- */

interface PanelProps {
  t: Translate
  locale: AppLocale
}

function PlatformPanel({
  platform,
  release,
  mirror,
  t,
  locale,
}: PanelProps & { platform: Exclude<DownloadTab, 'web'>; release: LatestRelease; mirror: Mirror }) {
  const assets = assetsFor(release.assets, platform)
  // primaryAsset 对「只有 rpm」这类组合会给 null，退回第一个能用的
  const primary = primaryAsset(release.assets, platform) ?? assets[0]
  const toHref = (url: string) => withMirror(url, mirror)

  if (!primary) {
    return (
      <div className="dl-card dl-empty">
        <Text as="p">{t('downloads.noAssets')}</Text>
        <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="dl-link">
          {t('downloads.releaseHistory')}
        </a>
      </div>
    )
  }

  return (
    <div className="dl-platform" data-has-qr={platform === 'android' ? 'true' : undefined}>
      <div className="dl-main">
        <RecommendedCard asset={primary} platform={platform} href={toHref(primary.url)} t={t} />
        <MoreFormats assets={assets.filter((asset) => asset.name !== primary.name)} toHref={toHref} t={t} />
      </div>
      {platform === 'android' ? (
        <QrCode
          url={toHref(primary.url)}
          title={t('downloads.qr.title')}
          hint={t('downloads.qr.hint')}
          alt={t('downloads.qr.alt')}
        />
      ) : null}
      <InstallNotes platform={platform} locale={locale} t={t} />
    </div>
  )
}

function WebPanel({ t, locale }: PanelProps) {
  return (
    <div className="dl-platform">
      <section className="dl-card dl-web-card" aria-labelledby="dl-web-title">
        <Text as="div" variant="title2" id="dl-web-title">
          {t('downloads.web.title')}
        </Text>
        <Text as="p" variant="callout" tone="secondary" className="dl-web-description">
          {t('downloads.web.description')}
        </Text>
        <AppLink
          href={ROUTES.auth.login}
          className="hig-btn hig-pressable dl-web-btn"
          data-style="prominent"
          data-size="xlarge"
        >
          <Glyph icon={Globe} size={20} />
          {t('downloads.web.open')}
        </AppLink>
      </section>
      <InstallNotes platform="web" locale={locale} t={t} />
    </div>
  )
}

/* ---------- 页面 ---------- */

export default function DownloadsPage() {
  const { locale, t } = useI18n()
  const { release: initialRelease, platform } = useLoaderData<typeof import('@/app/routes/downloads').loader>()

  const [release, setRelease] = useState<LatestRelease>(initialRelease)
  const [tab, setTab] = useState<DownloadTab>(() => tabForPlatform(platform))
  // SSR 不读 localStorage（ hydration 不一致），挂载后再套用用户上次选的下载源
  const [storedMirror, setStoredMirror] = useState<Mirror['id'] | null>(null)
  const [retrying, setRetrying] = useState(false)
  const panelId = useId()

  useEffect(() => {
    setStoredMirror(readStoredMirror())
  }, [])

  const mirror = mirrorById(storedMirror ?? defaultMirrorForLocale(locale).id)
  const chooseMirror = (next: Mirror) => {
    setStoredMirror(next.id)
    writeStoredMirror(next.id)
  }

  const publishedText = useLocalInstant(release.publishedAt, locale, DATE_OPTIONS[locale])
  const fetchedAtText = useLocalInstant(release.fetchedAt, locale, TIME_OPTIONS)

  const retry = async () => {
    setRetrying(true)
    try {
      setRelease(await fetchLatestRelease())
    } catch {
      // 没拿到就维持原提示，按钮恢复可点
    } finally {
      setRetrying(false)
    }
  }

  const tabLabels: Record<DownloadTab, string> = {
    windows: t('downloads.tabs.windows'),
    mac: t('downloads.tabs.mac'),
    linux: t('downloads.tabs.linux'),
    android: t('downloads.tabs.android'),
    web: t('downloads.tabs.web'),
  }

  return (
    <DownloadsRoot>
      <main className="dl-page">
        <AppLink href={ROUTES.root} className="dl-back">
          <Glyph icon={ChevronLeft} size={17} />
          {t('downloads.backToHome')}
        </AppLink>

        <header className="dl-header">
          <Text as="h1" variant="largetitle" className="dl-title">
            {t('downloads.title')}
          </Text>
          <div className="dl-header-row">
            <Text as="p" variant="callout" tone="secondary" className="dl-subtitle">
              {t('downloads.subtitle', { version: release.version, date: publishedText || '—' })}
            </Text>
            <MirrorToggle value={mirror} onChange={chooseMirror} t={t} />
          </div>
          <RetryNotice
            release={release}
            fetchedAtText={fetchedAtText}
            retrying={retrying}
            onRetry={retry}
            t={t}
          />
        </header>

        <PlatformTabs
          value={tab}
          onChange={setTab}
          labels={tabLabels}
          label={t('downloads.tabsLabel')}
          panelId={panelId}
        />

        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={tabId(panelId, tab)}
          className="dl-panel"
          // 只有切标签页时才需要重新聚焦面板内容；键盘用户从 tab 移过来有个落点
          tabIndex={-1}
        >
          {tab === 'web' ? (
            <WebPanel t={t} locale={locale} />
          ) : (
            <PlatformPanel platform={tab} release={release} mirror={mirror} t={t} locale={locale} />
          )}
        </div>

        <footer className="dl-footer">
          <Text as="span" variant="footnote" tone="secondary">
            {t('downloads.olderVersions')}
          </Text>{' '}
          <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="dl-link">
            {t('downloads.releaseHistory')}
          </a>
          {release.htmlUrl ? (
            <>
              <span className="dl-footer-sep" aria-hidden="true">
                ·
              </span>
              <a href={release.htmlUrl} target="_blank" rel="noreferrer" className="dl-link">
                {t('downloads.notesLink')}
              </a>
            </>
          ) : null}
        </footer>
      </main>
    </DownloadsRoot>
  )
}
