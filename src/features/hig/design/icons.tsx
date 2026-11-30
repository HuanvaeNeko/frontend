import type { LucideProps } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'

/**
 * 图标约定（HIG《Symbols》的精神，网页上用 lucide 顶替 SF Symbols）：
 * - 尺寸只有三档：17（行内 / 徽标旁）、20（控件默认）、24（大按钮、空状态）。
 * - 线宽统一 2；选中态「实心」= 把 fill 设成 currentColor，这是 HIG 里 selected variant 的做法。
 * - 每个纯图标按钮都要有 accessibility label，图标本身 aria-hidden。
 */

export type HigIconSize = 17 | 20 | 24

export type HigIcon = ComponentType<LucideProps>

export function iconProps(size: HigIconSize = 20, filled = false): LucideProps {
  return {
    size,
    strokeWidth: filled ? 0 : 2,
    fill: filled ? 'currentColor' : 'none',
    'aria-hidden': true,
    focusable: false,
  }
}

export interface GlyphProps {
  icon: HigIcon
  size?: HigIconSize
  /** 选中态：实心。 */
  filled?: boolean
  className?: string
}

export function Glyph({ icon: Icon, size = 20, filled = false, className }: GlyphProps) {
  return <Icon {...iconProps(size, filled)} className={className} />
}

/** 给「选中时换实心图标」的调用方用：没传 selected 图标就退回线框。 */
export function iconFor(icon: HigIcon, selectedIcon: HigIcon | undefined, selected: boolean, size: HigIconSize = 20, className?: string): ReactNode {
  return <Glyph icon={selected && selectedIcon ? selectedIcon : icon} size={size} filled={selected && !selectedIcon} className={className} />
}
