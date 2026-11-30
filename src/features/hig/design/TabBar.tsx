import { m, useReducedMotion } from 'motion/react'
import { useId, type ReactNode } from 'react'
import { LiquidGlass } from './LiquidGlass'
import { iconFor, type HigIcon } from './icons'

/**
 * 悬浮标签栏（HIG《Tab bars》）：手机上浮在内容上面的一块胶囊玻璃，
 * 选中项用实心图标 + tint 色；右侧可用 separator 隔出一个「搜索」位。
 * 往下滚时收起（minimized），往上滚再浮回来——由调用方决定时机。
 */

export interface TabItem<T extends string> {
  value: T
  label: string
  icon: HigIcon
  /** 选中时替换的图标（通常是 filled 版）；没传就把 icon 填充实心。 */
  iconSelected?: HigIcon
  badge?: number
}

export interface TabBarProps<T extends string> {
  tabs: readonly TabItem<T>[]
  value: T
  onChange: (value: T) => void
  minimized?: boolean
  /** separator 之后的尾部位置，一般放搜索。 */
  trailing?: ReactNode
  className?: string
}

export function TabBar<T extends string>({ tabs, value, onChange, minimized = false, trailing, className }: TabBarProps<T>) {
  const thumbId = useId()
  const reduceMotion = useReducedMotion()
  return (
    <LiquidGlass as="nav" className={['hig-tabbar', className ?? ''].filter(Boolean).join(' ')} lens data-minimized={minimized ? 'true' : undefined} aria-label="标签栏">
      {tabs.map((tab) => {
        const selected = tab.value === value
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={tab.label}
            className="hig-tabbar-item"
            data-selected={selected ? 'true' : undefined}
            onClick={() => onChange(tab.value)}
          >
            {selected ? <m.span layoutId={thumbId} className="hig-tabbar-selection" transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 38 }} aria-hidden="true" /> : null}
            <span className="hig-tabbar-icon" style={{ position: 'relative' }}>
              {iconFor(tab.icon, tab.iconSelected, selected, 24)}
              {tab.badge && tab.badge > 0 ? (
                <span className="hig-badge" style={{ position: 'absolute', top: -4, right: -10 }}>
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              ) : null}
            </span>
            <span className="hig-tabbar-label" style={{ position: 'relative' }}>
              {tab.label}
            </span>
          </button>
        )
      })}
      {trailing ? (
        <>
          <span className="hig-tabbar-separator" aria-hidden="true" />
          {trailing}
        </>
      ) : null}
    </LiquidGlass>
  )
}
