import { describe, expect, it } from 'vitest'
import { defaultMirrorForLocale, mirrorById, withMirror } from '../mirrors'
import { assetsFor, formatBytes, normalizeGitHubRelease, platformLabel, primaryAsset } from '../normalize'
import { detectPlatform } from '../platform'
import fallback from '../fallback.json'

const githubPayload = {
  tag_name: 'v1.1.55',
  published_at: '2026-10-20T14:24:23Z',
  html_url: 'https://github.com/huanwei520/Huanvae-Chat-App/releases/tag/v1.1.55',
  body: '## 更新内容',
  assets: [
    { name: 'Huanvae-Chat-App_1.1.55_x64-setup.exe', browser_download_url: 'https://github.com/x/setup.exe', size: 9_800_000, download_count: 4, digest: 'sha256:abc', created_at: '2026-10-20T14:00:00Z' },
    { name: 'Huanvae-Chat-App_1.1.55_x64-setup.exe.sig', browser_download_url: 'https://github.com/x/setup.exe.sig', size: 100 },
    { name: 'Huanvae-Chat-App_1.1.55_aarch64.dmg', browser_download_url: 'https://github.com/x/aarch64.dmg', size: 18_200_000, download_count: 2 },
    { name: 'Huanvae-Chat-App_aarch64.app.tar.gz', browser_download_url: 'https://github.com/x/app.tar.gz', size: 17_900_000 },
    { name: 'Huanvae-Chat-App_1.1.55_amd64.AppImage', browser_download_url: 'https://github.com/x/a.AppImage', size: 102_200_000 },
    { name: 'Huanvae-Chat-App_1.1.55_amd64.deb', browser_download_url: 'https://github.com/x/a.deb', size: 12_600_000 },
    { name: 'Huanvae-Chat-App_1.1.55_android.apk', browser_download_url: 'https://github.com/x/a.apk', size: 147_600_000 },
    { name: 'latest.json', browser_download_url: 'https://github.com/x/latest.json', size: 300 },
    { name: 'android-latest.json', browser_download_url: 'https://github.com/x/android-latest.json', size: 200 },
  ],
}

describe('normalizeGitHubRelease', () => {
  it('只保留安装包本体：签名、更新器清单、更新器用的 tar.gz 都不算', () => {
    const release = normalizeGitHubRelease(githubPayload, new Date('2026-11-30T00:00:00Z'))
    expect(release).not.toBeNull()
    expect(release?.version).toBe('1.1.55')
    expect(release?.source).toBe('github')
    expect(release?.assets.map((a) => a.name)).toEqual([
      'Huanvae-Chat-App_1.1.55_x64-setup.exe',
      'Huanvae-Chat-App_1.1.55_aarch64.dmg',
      'Huanvae-Chat-App_1.1.55_amd64.AppImage',
      'Huanvae-Chat-App_1.1.55_amd64.deb',
      'Huanvae-Chat-App_1.1.55_android.apk',
    ])
    expect(release?.assets[0].digest).toBe('sha256:abc')
    expect(release?.assets[1].digest).toBeNull()
  })

  it('空数据返回 null', () => {
    expect(normalizeGitHubRelease(null)).toBeNull()
    expect(normalizeGitHubRelease({ assets: [] })).toBeNull()
  })
})

describe('primaryAsset', () => {
  const release = normalizeGitHubRelease(githubPayload)!
  it('Windows 优先安装器，macOS 只有 Apple 芯片的 dmg', () => {
    expect(primaryAsset(release.assets, 'windows')?.name).toBe('Huanvae-Chat-App_1.1.55_x64-setup.exe')
    expect(primaryAsset(release.assets, 'mac')?.name).toBe('Huanvae-Chat-App_1.1.55_aarch64.dmg')
    expect(primaryAsset(release.assets, 'linux')?.name).toBe('Huanvae-Chat-App_1.1.55_amd64.AppImage')
    expect(primaryAsset(release.assets, 'android')?.name).toBe('Huanvae-Chat-App_1.1.55_android.apk')
    expect(assetsFor(release.assets, 'linux').map((a) => a.name)).toHaveLength(2)
  })

  it('仓库里的快照能直接用（v1.1.55，每个平台都有推荐包）', () => {
    const assets = fallback.assets.map((a) => ({ ...a }))
    for (const platform of ['windows', 'mac', 'linux', 'android'] as const) {
      expect(primaryAsset(assets, platform)).not.toBeNull()
    }
  })

  it('没有就是 null，不会乱推别的平台', () => {
    expect(primaryAsset([], 'windows')).toBeNull()
  })
})

describe('detectPlatform：只看 UA', () => {
  it('安卓 Chrome 的 platform 是 Linux，UA 里有 android，必须认成 android', () => {
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36')).toBe('android')
  })
  it('iPhone / iPad / Windows / Mac / Linux', () => {
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')).toBe('ios')
    expect(detectPlatform('Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile Safari/604.1')).toBe('ios')
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36')).toBe('windows')
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15')).toBe('mac')
    expect(detectPlatform('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36')).toBe('linux')
  })
  it('空的 UA 是 unknown', () => {
    expect(detectPlatform('')).toBe('unknown')
    expect(platformLabel('unknown')).toBe('Desktop')
  })
})

describe('下载源', () => {
  it('中文默认走加速，其他语言直连；不认识的 id 退回默认', () => {
    expect(defaultMirrorForLocale('zh-CN').id).toBe('accelerated')
    expect(defaultMirrorForLocale('en-US').id).toBe('direct')
    expect(mirrorById('nope').id).toBe('accelerated')
    expect(withMirror('https://github.com/x', mirrorById('direct'))).toBe('https://github.com/x')
    expect(withMirror('https://github.com/x', mirrorById('accelerated'))).toBe('https://ghfast.top/https://github.com/x')
  })
  it('文件大小按 MB 显示', () => {
    expect(formatBytes(9_800_000)).toBe('9.3 MB')
    expect(formatBytes(102_200_000)).toBe('97.5 MB')
    expect(formatBytes(500 * 1024)).toBe('500 KB')
    expect(formatBytes(0)).toBe('0 MB')
  })
})
