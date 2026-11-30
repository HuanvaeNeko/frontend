import { useEffect, useState } from 'react'
import { LiquidGlass, Text } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import { ROUTES } from '@/lib/routes'
import { formatBytes, platformLabel, primaryAsset } from '@/lib/releases/normalize'
import { detectPlatformFromNavigator } from '@/lib/releases/platform'
import { mirrorById, withMirror } from '@/lib/releases/mirrors'
import type { DetectedPlatform, LatestRelease, ReleasePlatform } from '@/lib/releases/types'

export interface DownloadBarProps {
  release: LatestRelease | null
}

function isReleasePlatform(platform: DetectedPlatform): platform is ReleasePlatform {
  return platform === 'windows' || platform === 'mac' || platform === 'linux' || platform === 'android'
}

/**
 * 首页底部那条「检测到 Windows · v1.1.55 [下载]」。
 * 平台只在客户端判（SSR 的 HTML 被边缘缓存成一份，不能因人而异）：水合前只显示「下载客户端」，水合后补平台名。
 */
export default function DownloadBar({ release }: DownloadBarProps) {
  const { t, locale } = useI18n()
  const [platform, setPlatform] = useState<DetectedPlatform>('unknown')
  useEffect(() => setPlatform(detectPlatformFromNavigator()), [])

  if (!release) {
    return (
      <LiquidGlass radius={22} className="mx-auto flex max-w-3xl flex-col items-center gap-3 px-6 py-5 text-center">
        <Text className="hig-secondary">{t('landing.downloadBar.unavailable')}</Text>
        <a href="https://github.com/huanwei520/Huanvae-Chat-App/releases" className="hig-tint">{t('landing.downloadBar.allPlatforms')}</a>
      </LiquidGlass>
    )
  }

  const asset = isReleasePlatform(platform) ? primaryAsset(release.assets, platform) : null
  const mirror = mirrorById(locale.toLowerCase().startsWith('zh') ? 'accelerated' : 'direct')
  const label = asset ? platformLabel(platform) : null

  return (
    <LiquidGlass radius={22} className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <Text variant="headline">{t('landing.downloadBar.title', { version: release.version })}</Text>
        <Text variant="subheadline" tone="secondary">
          {asset && label ? t('landing.downloadBar.detectedLine', { platform: label, size: formatBytes(asset.size) }) : t('landing.hero.platforms')}
        </Text>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {asset && label ? (
          <a href={withMirror(asset.url, mirror)} className="hig-btn hig-pressable" data-style="prominent" data-size="large">
            {t('landing.downloadBar.download', { platform: label })}
          </a>
        ) : null}
        <a href={ROUTES.downloads} className="hig-btn hig-pressable" data-style="glass" data-size="large">
          {t('landing.downloadBar.allPlatforms')}
        </a>
      </div>
    </LiquidGlass>
  )
}
