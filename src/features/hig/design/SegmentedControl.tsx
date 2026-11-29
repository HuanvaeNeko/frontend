import { m, useReducedMotion } from 'motion/react'
import { useId, type ReactNode } from 'react'
import { LiquidGlass } from './LiquidGlass'

/**
 * 分段控件（HIG《Segmented controls》）：一块玻璃里若干段，选中那段下面有一枚会滑动的白块。
 * 滑动靠 Motion 的 layoutId；需要在根上有 <LazyMotion features={domAnimation}>，没的话只是不滑。
 */

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  /** 无障碍名称，比如「排序方式」。 */
  label: string
  className?: string
  disabled?: boolean
  lens?: boolean
}

export function SegmentedControl<T extends string>({ options, value, onChange, label, className, disabled = false, lens = false }: SegmentedControlProps<T>) {
  const thumbId = useId()
  const reduceMotion = useReducedMotion()
  return (
    <LiquidGlass
      as="div"
      className={['hig-segmented', className ?? ''].filter(Boolean).join(' ')}
      lens={lens}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            className="hig-segmented-item"
            data-selected={selected ? 'true' : undefined}
            disabled={disabled}
            onClick={() => {
              if (!selected) onChange(option.value)
            }}
          >
            {selected ? <m.span layoutId={thumbId} className="hig-segmented-thumb" style={{ right: 0 }} transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 540, damping: 42 }} aria-hidden="true" /> : null}
            {option.icon}
            {option.label}
          </button>
        )
      })}
    </LiquidGlass>
  )
}
