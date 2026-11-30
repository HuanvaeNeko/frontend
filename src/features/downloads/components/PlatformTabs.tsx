import { LiquidGlass } from '@/features/hig/design'
import type { DetectedPlatform } from '@/lib/releases/types'
import { m, useReducedMotion } from 'motion/react'
import { useEffect, useRef, type KeyboardEvent } from 'react'

export type DownloadTab = 'windows' | 'mac' | 'linux' | 'android' | 'web'
export const DOWNLOAD_TABS: readonly DownloadTab[] = ['windows', 'mac', 'linux', 'android', 'web']

/** loader 探测到的平台 → 默认选中的标签页：iOS 没有安装包，走网页版；探测不出来就当 Windows。 */
export function tabForPlatform(platform: DetectedPlatform): DownloadTab {
  switch (platform) {
    case 'windows':
    case 'mac':
    case 'linux':
    case 'android':
      return platform
    case 'ios':
      return 'web'
    default:
      return 'windows'
  }
}

interface PlatformTabsProps {
  value: DownloadTab
  onChange: (tab: DownloadTab) => void
  /** 每个标签页的可见文案（已翻译） */
  labels: Record<DownloadTab, string>
  /** tablist 的 aria-label（已翻译） */
  label: string
  /** 对应 tabpanel 的 id；每个 tab 自己的 id 是 `${panelId}-tab-${platform}`，tabpanel 用它做 aria-labelledby */
  panelId: string
}

export function tabId(panelId: string, tab: DownloadTab): string {
  return `${panelId}-tab-${tab}`
}

/**
 * HIG 风格的玻璃标签行。用 role="tablist"/"tab" + 左右方向键（首尾循环），
 * 焦点跟着选中项走；手机上整行可横向滚动，选中项自动滚进可视区。
 */
export function PlatformTabs({ value, onChange, labels, label, panelId }: PlatformTabsProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Partial<Record<DownloadTab, HTMLButtonElement | null>>>({})
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const el = tabRefs.current[value]
    // happy-dom 没有 scrollIntoView，浏览器里只滚横向、不动页面纵向位置
    el?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [value])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = DOWNLOAD_TABS.indexOf(value)
    let next: number
    switch (event.key) {
      case 'ArrowRight':
        next = (current + 1) % DOWNLOAD_TABS.length
        break
      case 'ArrowLeft':
        next = (current - 1 + DOWNLOAD_TABS.length) % DOWNLOAD_TABS.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = DOWNLOAD_TABS.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    const tab = DOWNLOAD_TABS[next]
    if (tab === undefined) return
    onChange(tab)
    tabRefs.current[tab]?.focus()
  }

  return (
    <div className="dl-tabs-scroll" ref={scrollRef}>
      <LiquidGlass as="div" role="tablist" aria-label={label} className="dl-tabs" onKeyDown={onKeyDown}>
        {DOWNLOAD_TABS.map((tab) => {
          const selected = tab === value
          return (
            <button
              key={tab}
              ref={(el) => {
                tabRefs.current[tab] = el
              }}
              id={tabId(panelId, tab)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              data-selected={selected ? 'true' : undefined}
              className="dl-tab hig-pressable"
              onClick={() => onChange(tab)}
            >
              {selected ? (
                <m.span
                  layoutId={`${panelId}-thumb`}
                  className="dl-tab-thumb"
                  transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 560, damping: 44 }}
                  aria-hidden="true"
                />
              ) : null}
              <span className="dl-tab-label">{labels[tab]}</span>
            </button>
          )
        })}
      </LiquidGlass>
    </div>
  )
}
