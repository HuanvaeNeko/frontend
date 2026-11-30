import type { ReactNode } from 'react'
import { LiquidGlass } from './LiquidGlass'

/**
 * 工具栏（HIG《Toolbars》）：按功能分组，每组共用一块玻璃，组与组之间是固定间距；
 * 一组里不要混排文字和图标。侧栏本身已经是玻璃，所以在玻璃里的那层工具栏不再套玻璃，
 * 只有 ToolbarGroup 是玻璃。
 */

export function Toolbar({ children, className, ...rest }: { children: ReactNode; className?: string } & Record<string, unknown>) {
  return (
    <div className={['hig-toolbar', className ?? ''].filter(Boolean).join(' ')} {...rest}>
      {children}
    </div>
  )
}

export function ToolbarGroup({ children, className, lens = false }: { children: ReactNode; className?: string; lens?: boolean }) {
  return (
    <LiquidGlass as="div" className={['hig-toolbar-group', className ?? ''].filter(Boolean).join(' ')} lens={lens} role="group">
      {children}
    </LiquidGlass>
  )
}

export function ToolbarSpacer() {
  return <span className="hig-toolbar-spacer" aria-hidden="true" />
}

export function ToolbarFlex({ children }: { children?: ReactNode }) {
  return <span className="hig-toolbar-flex">{children}</span>
}

/** 滚动边缘效果：内容从玻璃下面滚过时被模糊、渐隐（HIG《Scroll edge effects》的 soft 样式）。 */
export function ScrollEdge({ edge }: { edge: 'top' | 'bottom' }) {
  return <div className="hig-scroll-edge" data-edge={edge} aria-hidden="true" />
}
