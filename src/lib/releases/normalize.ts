import type { DetectedPlatform, ReleaseAsset, ReleasePlatform, LatestRelease } from './types'

/** 安装包本体。签名（.sig）、更新器清单（*.json）和更新器用的 .app.tar.gz 不算——下载页不给人看这些。 */
const INSTALLER = /\.(exe|msi|dmg|appimage|deb|rpm|apk)$/i

interface GitHubAsset {
  name?: string
  browser_download_url?: string
  size?: number
  download_count?: number
  digest?: string | null
  created_at?: string
}

interface GitHubReleaseShape {
  tag_name?: string
  published_at?: string
  html_url?: string
  body?: string
  assets?: GitHubAsset[]
}

export function normalizeGitHubRelease(json: unknown, now: Date = new Date()): LatestRelease | null {
  if (!json || typeof json !== 'object') return null
  const release = json as GitHubReleaseShape
  if (!release.tag_name) return null
  const assets: ReleaseAsset[] = (release.assets ?? [])
    .filter((asset): asset is Required<Pick<GitHubAsset, 'name' | 'browser_download_url' | 'size'>> & GitHubAsset => Boolean(asset.name && asset.browser_download_url && INSTALLER.test(asset.name)))
    .map((asset) => ({
      name: asset.name,
      url: asset.browser_download_url,
      size: asset.size ?? 0,
      downloads: asset.download_count ?? 0,
      digest: asset.digest ?? null,
      createdAt: asset.created_at ?? null,
    }))
  return {
    tag: release.tag_name,
    version: release.tag_name.replace(/^v/i, ''),
    publishedAt: release.published_at ?? null,
    htmlUrl: release.html_url ?? '',
    notes: release.body ?? '',
    assets,
    fetchedAt: now.toISOString(),
    source: 'github',
  }
}

export function assetsFor(assets: ReleaseAsset[], platform: ReleasePlatform): ReleaseAsset[] {
  switch (platform) {
    case 'windows':
      return assets.filter((a) => /\.(exe|msi)$/i.test(a.name))
    case 'mac':
      return assets.filter((a) => /\.dmg$/i.test(a.name))
    case 'linux':
      return assets.filter((a) => /\.(appimage|deb|rpm)$/i.test(a.name))
    case 'android':
      return assets.filter((a) => /\.apk$/i.test(a.name))
  }
}

/**
 * 这个平台「点一下就该下」的那个文件。macOS 只发 Apple 芯片版（tauri 的构建矩阵里只有 darwin-aarch64），
 * 所以不用看 CPU：有 .dmg 就是它。
 */
export function primaryAsset(assets: ReleaseAsset[], platform: ReleasePlatform): ReleaseAsset | null {
  const list = assetsFor(assets, platform)
  const by = (...patterns: RegExp[]) => {
    for (const pattern of patterns) {
      const hit = list.find((a) => pattern.test(a.name))
      if (hit) return hit
    }
    return null
  }
  switch (platform) {
    case 'windows':
      return by(/_x64-setup\.exe$/i, /\.msi$/i, /\.exe$/i)
    case 'mac':
      return by(/_aarch64\.dmg$/i, /\.dmg$/i)
    case 'linux':
      return by(/\.appimage$/i, /\.deb$/i)
    case 'android':
      return by(/\.apk$/i)
  }
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  if (mb < 1) return `${Math.round(bytes / 1024)} KB`
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(digits)} MB`
}

const PLATFORM_LABELS: Record<DetectedPlatform, string> = {
  windows: 'Windows',
  mac: 'macOS',
  linux: 'Linux',
  android: 'Android',
  ios: 'iOS',
  unknown: 'Desktop',
}

export function platformLabel(platform: DetectedPlatform): string {
  return PLATFORM_LABELS[platform]
}
