import { Glyph, Text } from '@/features/hig/design'
import { formatBytes, platformLabel } from '@/lib/releases/normalize'
import type { ReleaseAsset, ReleasePlatform } from '@/lib/releases/types'
import { Download, Laptop, Monitor, Smartphone, Terminal, type LucideIcon } from 'lucide-react'
import { ChecksumCopy, type Translate } from './CopyButton'

/** 文件图标格子用的小图，纯装饰，按平台换。 */
const PLATFORM_ICON: Record<ReleasePlatform, LucideIcon> = {
  windows: Monitor,
  mac: Laptop,
  linux: Terminal,
  android: Smartphone,
}

interface RecommendedCardProps {
  asset: ReleaseAsset
  platform: ReleasePlatform
  /** 已经套好镜像前缀的下载地址 */
  href: string
  t: Translate
}

/** 推荐卡片：徽标 + 文件名 + 大下载按钮，下面大小 / SHA-256 两行。 */
export function RecommendedCard({ asset, platform, href, t }: RecommendedCardProps) {
  const Icon = PLATFORM_ICON[platform]
  const titleId = `${platform}-recommended`
  return (
    <section className="dl-card dl-recommended" aria-labelledby={titleId}>
      <div className="dl-recommended-top">
        <span className="hig-badge" data-variant="tint">
          {t('downloads.recommended')}
        </span>
        <Text as="span" variant="footnote" tone="secondary" className="dl-recommended-platform">
          {platformLabel(platform)}
        </Text>
      </div>
      <div className="dl-recommended-main">
        <span className="dl-file-icon" aria-hidden="true">
          <Glyph icon={Icon} size={24} />
        </span>
        <div className="dl-file-main">
          <Text as="div" variant="footnote" tone="secondary" className="dl-meta-label">
            {t('downloads.fileLabel')}
          </Text>
          <Text as="div" variant="title3" className="dl-file-name" id={titleId}>
            {asset.name}
          </Text>
        </div>
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="hig-btn hig-pressable dl-download-btn"
          data-style="prominent"
          data-size="large"
        >
          <Glyph icon={Download} size={20} />
          {t('downloads.download')}
        </a>
      </div>
      <dl className="dl-meta">
        <div className="dl-meta-row">
          <dt className="dl-meta-label">{t('downloads.sizeLabel')}</dt>
          <dd className="dl-meta-value">{formatBytes(asset.size)}</dd>
        </div>
        {asset.digest ? (
          <div className="dl-meta-row">
            <dt className="dl-meta-label">{t('downloads.checksumLabel')}</dt>
            <dd className="dl-meta-value">
              <ChecksumCopy
                digest={asset.digest}
                copyLabel={t('downloads.copy')}
                copiedLabel={t('downloads.copied')}
                checksumLabel={t('downloads.checksumLabel')}
              />
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  )
}

interface MoreFormatsProps {
  assets: ReleaseAsset[]
  /** 把原始地址套上当前镜像 */
  toHref: (url: string) => string
  t: Translate
}

/** 其他格式：每行一个文件，整行是链接，右边大小 + 下载图标。 */
export function MoreFormats({ assets, toHref, t }: MoreFormatsProps) {
  if (assets.length === 0) return null
  return (
    <section className="hig-section dl-formats" aria-labelledby="dl-formats-title">
      <h2 className="hig-section-header dl-section-title" id="dl-formats-title">
        {t('downloads.moreFormats')}
      </h2>
      {assets.map((asset) => (
        <a
          key={asset.name}
          href={toHref(asset.url)}
          target="_blank"
          rel="noreferrer"
          className="hig-row dl-format-row"
        >
          <span className="hig-row-main">
            <span className="hig-row-title dl-format-name">{asset.name}</span>
          </span>
          <span className="hig-row-accessory dl-format-size">{formatBytes(asset.size)}</span>
          <Glyph icon={Download} size={17} className="dl-format-icon" />
        </a>
      ))}
    </section>
  )
}
