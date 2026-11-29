import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { LiquidGlass } from './LiquidGlass'

/**
 * 按钮（HIG《Buttons》）：
 * - glass：液态玻璃按钮，工具栏、导航栏、浮动操作用它。
 * - prominentGlass：着色玻璃，整个界面只放一个。
 * - prominent：实色（tint），表单的主按钮；gray：实色灰，次要动作；tinted：浅色底 tint 字；
 *   plain：纯文字，工具栏里的「取消 / 完成」那种。
 * - 圆角默认胶囊；大按钮（large / xlarge）是 HIG 专门给触控的尺寸。
 */

export type ButtonStyle = 'plain' | 'gray' | 'tinted' | 'prominent' | 'glass' | 'prominentGlass'
export type ButtonSize = 'small' | 'regular' | 'large' | 'xlarge'

export interface ButtonProps extends ComponentPropsWithoutRef<'button'> {
  variant?: ButtonStyle
  size?: ButtonSize
  /** 破坏性动作：tint 换成系统红。 */
  destructive?: boolean
  /** 玻璃按钮开透镜（仅 Chromium）。 */
  lens?: boolean
  children?: ReactNode
}

const GLASS_STYLES: ReadonlySet<ButtonStyle> = new Set(['glass', 'prominentGlass'])

export function Button({ variant: styleName = 'prominent', size = 'regular', destructive = false, lens = false, className, children, type = 'button', ...rest }: ButtonProps) {
  const classes = ['hig-btn', 'hig-pressable', className ?? ''].filter(Boolean).join(' ')
  const dataAttrs = {
    'data-style': styleName,
    'data-size': size,
    'data-destructive': destructive ? 'true' : undefined,
    className: classes,
    type,
  }
  if (GLASS_STYLES.has(styleName)) {
    return (
      <LiquidGlass as="button" tinted={styleName === 'prominentGlass'} lens={lens} {...dataAttrs} {...rest}>
        {children}
      </LiquidGlass>
    )
  }
  return (
    <button {...dataAttrs} {...rest}>
      {children}
    </button>
  )
}

export type IconButtonVariant = 'plain' | 'glass' | 'gray' | 'prominent'

export interface IconButtonProps extends ComponentPropsWithoutRef<'button'> {
  /** 必填：无障碍标签（HIG：每个图标按钮都要能被读出来）。 */
  label: string
  variant?: IconButtonVariant
  size?: 'regular' | 'large'
  lens?: boolean
  children: ReactNode
}

export function IconButton({ label, variant = 'plain', size = 'regular', lens = false, className, children, type = 'button', ...rest }: IconButtonProps) {
  const classes = ['hig-icon-btn', 'hig-pressable', className ?? ''].filter(Boolean).join(' ')
  const dataAttrs = {
    'aria-label': label,
    'data-variant': variant,
    'data-size': size,
    className: classes,
    type,
  }
  if (variant === 'glass') {
    return (
      <LiquidGlass as="button" lens={lens} {...dataAttrs} {...rest}>
        {children}
      </LiquidGlass>
    )
  }
  return (
    <button {...dataAttrs} {...rest}>
      {children}
    </button>
  )
}
