import { ChevronRight } from 'lucide-react'
import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react'
import { iconProps } from './icons'

/**
 * 分组列表（HIG《Lists》）：圆角分组卡片 + 行。行 = 左侧 29px 圆角方块图标（设置类）
 * 或头像（通讯录类）+ 标题 / 副标题 + 右侧附件 + 可选的箭头。
 * 行与行之间是半像素分隔线，缩进到文字起点。
 */

export function Section({ className, children, ...rest }: { className?: string; children: ReactNode } & Record<string, unknown>) {
  return (
    <div className={['hig-section', className ?? ''].filter(Boolean).join(' ')} {...rest}>
      {children}
    </div>
  )
}

export function SectionHeader({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={['hig-section-header', className ?? ''].filter(Boolean).join(' ')}>{children}</div>
}

export function SectionFooter({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={['hig-section-footer', className ?? ''].filter(Boolean).join(' ')}>{children}</div>
}

/** 行上还能透传任意 HTML 属性（data-testid / onContextMenu / onKeyDown / tabIndex …），都会落到最外层元素上。 */
export interface RowProps extends Omit<ComponentPropsWithoutRef<'div'>, 'title' | 'onClick' | 'children'> {
  title: ReactNode
  subtitle?: ReactNode
  /** 设置行的彩色方块图标。 */
  icon?: ReactNode
  /** 方块底色，默认 tint。 */
  iconColor?: string
  /** 自定义左侧（头像之类），给了就不渲染 icon。 */
  leading?: ReactNode
  /** 右侧附件：文字 / 开关 / 徽标。 */
  accessory?: ReactNode
  /** 导航行默认带箭头；传 false 关掉。 */
  chevron?: boolean
  selected?: boolean
  href?: string
  onClick?: () => void
  disabled?: boolean
  className?: string
}

export function Row({ title, subtitle, icon, iconColor, leading, accessory, chevron, selected = false, href, onClick, disabled = false, className, ...rest }: RowProps) {
  const Tag: ElementType = href ? 'a' : onClick ? 'button' : 'div'
  const showChevron = chevron ?? Boolean(href || onClick)
  const classes = ['hig-row', className ?? ''].filter(Boolean).join(' ')
  const { 'aria-current': ariaCurrent, ...passthrough } = rest
  const shared = {
    className: classes,
    'data-selected': selected ? 'true' : undefined,
    'aria-current': selected ? ('page' as const) : ariaCurrent,
  }
  return (
    <Tag {...(passthrough as Record<string, unknown>)} {...(shared as Record<string, unknown>)} {...(href ? { href } : {})} {...(onClick ? { type: 'button', onClick, disabled } : {})}>
      {leading ?? (icon ? <span className="hig-row-icon" style={{ background: iconColor ?? 'var(--tint)' }}>{icon}</span> : null)}
      <span className="hig-row-main">
        <span className="hig-row-title">{title}</span>
        {subtitle ? <span className="hig-row-subtitle">{subtitle}</span> : null}
      </span>
      {accessory ? <span className="hig-row-accessory">{accessory}</span> : null}
      {showChevron ? (
        <span className="hig-row-accessory" aria-hidden="true">
          <ChevronRight {...iconProps(17)} />
        </span>
      ) : null}
    </Tag>
  )
}
