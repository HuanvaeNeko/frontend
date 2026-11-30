import type { DetectedPlatform } from './types'

/**
 * 只看 UA，不看 navigator.platform：安卓Chrome的 platform 是 "Linux armv8l"，老代码因此给手机用户推 AppImage。
 * iPadOS 13+ 的 Safari 把自己伪装成 Macintosh，只能靠触控点数把它认回来——这里拿不到，所以 iPad 会落到 mac，
 * 下载页的 macOS 页签上写清楚了「只有 Apple 芯片版本」，问题不大。
 */
export function detectPlatform(userAgent: string): DetectedPlatform {
  const ua = userAgent.toLowerCase()
  if (!ua) return 'unknown'
  if (/iphone|ipod|ipad/.test(ua)) return 'ios'
  if (/android/.test(ua)) return 'android'
  if (/windows/.test(ua)) return 'windows'
  if (/macintosh|mac os x/.test(ua)) return 'mac'
  if (/linux|x11/.test(ua)) return 'linux'
  if (/cros/.test(ua)) return 'linux'
  return 'unknown'
}

/** 首页下载条用的 UA（只在客户端读，避免 SSR 的 HTML 因人而异） */
export function detectPlatformFromNavigator(nav: { userAgent: string } = navigator): DetectedPlatform {
  return detectPlatform(nav.userAgent)
}
