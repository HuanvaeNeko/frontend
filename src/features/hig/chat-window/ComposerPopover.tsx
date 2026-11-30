import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react'
import { HigPortal, LiquidGlass } from '../design'

export interface ComposerPopoverProps {
  open: boolean
  onClose: () => void
  /** 触发器（用来定位 + 关闭时还焦点）；IconButton 不转发 ref，所以外面套一层 span 当锚点 */
  anchorRef: RefObject<HTMLElement | null>
  /** 默认从触发器上方弹出（输入栏贴着窗口底部）；传 'bottom' 改到下方 */
  placement?: 'top' | 'bottom'
  /** 水平对齐：'start' 左边贴触发器左边，'end' 右边贴触发器右边（表情面板在栏的最右侧，用 end） */
  align?: 'start' | 'end'
  role?: 'menu' | 'dialog'
  'aria-label'?: string
  testId?: string
  className?: string
  children: ReactNode
}

/**
 * 输入栏的小玻璃浮层（附件菜单 / 表情面板共用）。
 * design/Menu 只会往锚点下方弹，而输入栏在窗口最底部，所以这里自己定位：portal 到 .hig 根下、
 * position: fixed 挂在触发器上方（量一次面板宽度后夹在视口里，不会像只设 left 那样从右边溢出）；
 * 点外面 / Escape 关闭并把焦点还给触发器（和 Menu 的手感一致）。
 * z-index 要高于 `.hig-window`（hig.css 给它 z-index: 1 压在壁纸上），否则 portal 出去的浮层会被整个窗口盖住。
 */
export function ComposerPopover({ open, onClose, anchorRef, placement = 'top', align = 'start', role, 'aria-label': ariaLabel, testId, className = '', children }: ComposerPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    const panel = panelRef.current
    const anchor = anchorRef.current
    if (panel && anchor) {
      const rect = anchor.getBoundingClientRect()
      const width = panel.offsetWidth
      const wanted = align === 'end' ? rect.right - width : rect.left
      const left = Math.min(Math.max(wanted, 8), Math.max(8, window.innerWidth - width - 8))
      panel.style.left = `${left}px`
      if (placement === 'top') {
        panel.style.bottom = `${window.innerHeight - rect.top + 8}px`
      } else {
        panel.style.top = `${rect.bottom + 8}px`
      }
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (anchorRef.current?.contains(target) || panelRef.current?.contains(target)) return
      onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
      anchorRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, anchorRef, align, placement])

  if (!open) return null

  const style: CSSProperties =
    placement === 'top'
      ? { position: 'fixed', left: 0, bottom: 0, margin: 0, zIndex: 50 }
      : { position: 'fixed', left: 0, top: 0, margin: 0, zIndex: 50 }
  const glass = (
    <LiquidGlass radius="var(--r-popover)" className={className} style={{ margin: 0 }}>
      {children}
    </LiquidGlass>
  )
  return (
    <HigPortal>
      {role === 'menu' ? (
        <div ref={panelRef} style={style} role="menu" aria-label={ariaLabel} data-testid={testId}>
          {glass}
        </div>
      ) : (
        <div ref={panelRef} style={style} role="dialog" aria-label={ariaLabel} data-testid={testId}>
          {glass}
        </div>
      )}
    </HigPortal>
  )
}
