import { describe, expect, it } from 'vitest'
import { formatRelativeTime, RELATIVE_TIME_LIMIT } from '../relativeTime'

/** 设备「最后活跃」：一分钟内 → 刚刚；一小时 / 一天以内 → 相对；超过 7 天 → 绝对日期（旧版行为）。 */

const t = (key: string, params?: Record<string, string | number>) => (params ? `${key}:${Object.values(params).join(',')}` : key)
const now = new Date('2024-05-13T07:08:09.000Z').getTime()
const iso = (msAgo: number) => new Date(now - msAgo).toISOString()
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('formatRelativeTime', () => {
  it('null / 非法输入 → null', () => {
    expect(formatRelativeTime(null, t, now)).toBeNull()
    expect(formatRelativeTime('not-a-date', t, now)).toBeNull()
  })

  it('一分钟内 → 刚刚；之后按分钟 / 小时 / 天', () => {
    expect(formatRelativeTime(iso(5_000), t, now)).toBe('devices.time.justNow')
    expect(formatRelativeTime(iso(5 * MIN), t, now)).toBe('devices.time.minutesAgo:5')
    expect(formatRelativeTime(iso(3 * HOUR), t, now)).toBe('devices.time.hoursAgo:3')
    expect(formatRelativeTime(iso(2 * DAY), t, now)).toBe('devices.time.daysAgo:2')
  })

  it('未来时间按「刚刚」处理（时钟偏差不显示负数）', () => {
    expect(formatRelativeTime(iso(-5 * MIN), t, now)).toBe('devices.time.justNow')
  })

  it('7 天边界：6 天 23:59 仍是「6 天前」，满 7 天切换成绝对日期', () => {
    expect(RELATIVE_TIME_LIMIT).toBe(7 * DAY)
    expect(formatRelativeTime(iso(7 * DAY - MIN), t, now)).toBe('devices.time.daysAgo:6')
    expect(formatRelativeTime(iso(7 * DAY), t, now, 'zh-CN')).toBe(new Date(now - 7 * DAY).toLocaleDateString('zh-CN'))
    expect(formatRelativeTime(iso(30 * DAY), t, now, 'en-US')).toBe(new Date(now - 30 * DAY).toLocaleDateString('en-US'))
  })

  it('不传 locale 时用运行环境默认日期格式', () => {
    expect(formatRelativeTime(iso(7 * DAY), t, now)).toBe(new Date(now - 7 * DAY).toLocaleDateString())
  })
})
