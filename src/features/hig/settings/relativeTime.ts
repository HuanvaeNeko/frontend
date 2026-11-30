/**
 * ISO 时间 → 「刚刚 / n 分钟前 / n 小时前 / n 天前」。
 * 复用 devices 模块已有的 i18n 键，设置页里的设备与授权列表共用。
 */
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

type Translate = (key: string, params?: Record<string, string | number>) => string

export function formatRelativeTime(iso: string | null | undefined, t: Translate, now: number = Date.now()): string | null {
  if (!iso) return null
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  const diff = Math.max(0, now - time)
  if (diff < MINUTE) return t('devices.time.justNow')
  if (diff < HOUR) return t('devices.time.minutesAgo', { n: Math.floor(diff / MINUTE) })
  if (diff < DAY) return t('devices.time.hoursAgo', { n: Math.floor(diff / HOUR) })
  return t('devices.time.daysAgo', { n: Math.floor(diff / DAY) })
}
