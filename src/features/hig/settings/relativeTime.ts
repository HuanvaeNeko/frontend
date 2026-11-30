/**
 * ISO 时间 → 「刚刚 / n 分钟前 / n 小时前 / n 天前」。
 * 复用 devices 模块已有的 i18n 键，设置页里的设备与授权列表共用。
 * 超过 7 天改显示绝对日期（与旧版 DevicesPage 一致）：相对时间到了「8 天前」已经不如日期直观。
 */
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 相对时间的上限：不到 7 天显示「n 天前」，达到 7 天显示日期。 */
export const RELATIVE_TIME_LIMIT = 7 * DAY

type Translate = (key: string, params?: Record<string, string | number>) => string

export function formatRelativeTime(iso: string | null | undefined, t: Translate, now: number = Date.now(), locale?: string): string | null {
  if (!iso) return null
  const date = new Date(iso)
  const time = date.getTime()
  if (Number.isNaN(time)) return null
  const diff = Math.max(0, now - time)
  if (diff >= RELATIVE_TIME_LIMIT) return date.toLocaleDateString(locale)
  if (diff < MINUTE) return t('devices.time.justNow')
  if (diff < HOUR) return t('devices.time.minutesAgo', { n: Math.floor(diff / MINUTE) })
  if (diff < DAY) return t('devices.time.hoursAgo', { n: Math.floor(diff / HOUR) })
  return t('devices.time.daysAgo', { n: Math.floor(diff / DAY) })
}
