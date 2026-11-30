import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HigPortal } from './Portal'
import { LiquidGlass } from './LiquidGlass'

/**
 * 菜单（HIG《Menus》）：从触发它的控件旁边浮出来的一块玻璃，项 = 图标 + 文字 + 可选快捷键。
 * 用法：
 *   <Menu items={[…]} onSelect={(id) => …}>
 *     {({ open, toggle, triggerProps }) => <IconButton label="更多" {...triggerProps} onClick={toggle} … />}
 *   </Menu>
 * 键盘：上下箭头移动，Enter 选中，Escape 关闭并把焦点还给触发器。
 */

export interface MenuItem {
  id: string
  label: ReactNode
  icon?: ReactNode
  destructive?: boolean
  disabled?: boolean
  shortcut?: string
  separatorBefore?: boolean
}

export interface MenuRenderProps {
  open: boolean
  toggle: () => void
  triggerProps: {
    'aria-haspopup': 'menu'
    'aria-expanded': boolean
    'aria-controls': string | undefined
  }
}

export interface MenuProps {
  items: readonly MenuItem[]
  onSelect: (id: string) => void
  children: (props: MenuRenderProps) => ReactNode
  align?: 'start' | 'end'
  className?: string
  /** 锚点（包着触发器的 span）的样式，合并在默认的 `position: relative; display: inline-flex` 之后。
   *  让整行当触发器时传 `{ display: 'flex', width: '100%', minWidth: 0 }`，行就能撑满容器。 */
  anchorStyle?: CSSProperties
}

export function Menu({ items, onSelect, children, align = 'start', className, anchorStyle }: MenuProps) {
  const menuId = useId()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const anchor = useRef<HTMLSpanElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const close = useCallback((restoreFocus = true) => {
    setOpen(false)
    setActiveIndex(-1)
    if (restoreFocus) trigger.current?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    const first = items.findIndex((item) => !item.disabled)
    setActiveIndex(first)
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      // 菜单本身是 portal 出去的，不在锚点里：点在菜单上不算「点外面」，否则 pointerdown 就把它卸载了，click 永远到不了。
      if (menuRef.current?.contains(target)) return
      if (anchor.current && !anchor.current.contains(target)) close(false)
    }
    const onFocusOut = (event: FocusEvent) => {
      if (anchor.current && !anchor.current.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) close(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('focusin', onFocusOut)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('focusin', onFocusOut)
    }
  }, [open, items])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        close()
        return
      }
      const enabled = items.map((item, index) => (item.disabled ? -1 : index)).filter((index) => index >= 0)
      if (enabled.length === 0) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const position = enabled.indexOf(activeIndex)
        const delta = event.key === 'ArrowDown' ? 1 : -1
        const next = position === -1 ? enabled[0] : enabled[(position + delta + enabled.length) % enabled.length]
        setActiveIndex(next)
        menuRef.current?.querySelectorAll<HTMLElement>('.hig-menu-item')[next]?.focus()
      } else if (event.key === 'Enter' || event.key === ' ') {
        const current = items[activeIndex]
        if (current && !current.disabled) {
          event.preventDefault()
          onSelect(current.id)
          close()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, activeIndex, items, onSelect])

  const toggle = () => {
    setOpen((value) => !value)
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }

  return (
    <span ref={anchor} className={['hig-menu-anchor', className ?? ''].filter(Boolean).join(' ')} style={{ position: 'relative', display: 'inline-flex', ...anchorStyle }}>
      {children({ open, toggle, triggerProps: { 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? menuId : undefined } })}
      {open ? (
        <HigPortal>
          {/* portal 出去后没了锚点，所以坐标用 fixed：量一次触发器的位置就够（菜单不跟随滚动，关掉即止）。 */}
          <MenuSurface
            ref={menuRef}
            id={menuId}
            items={items}
            activeIndex={activeIndex}
            onHover={setActiveIndex}
            onSelect={(id) => {
              onSelect(id)
              close()
            }}
            anchorRect={anchor.current?.getBoundingClientRect() ?? null}
            align={align}
          />
        </HigPortal>
      ) : null}
    </span>
  )
}

interface MenuSurfaceProps {
  id: string
  items: readonly MenuItem[]
  activeIndex: number
  onHover: (index: number) => void
  onSelect: (id: string) => void
  anchorRect: DOMRect | null
  align: 'start' | 'end'
}

const MENU_GAP = 6

const MenuSurface = forwardRef<HTMLElement, MenuSurfaceProps>(function MenuSurface({ id, items, activeIndex, onHover, onSelect, anchorRect, align }, ref) {
  const surfaceRef = useRef<HTMLElement | null>(null)
  // 默认从触发器下沿往下弹；下方放不下（靠近视口底部的消息 / 列表行）且上方放得下时翻到上面。
  // 先按默认位置渲染，量到自己的高度后再定：放得下的话样式不变。
  const [height, setHeight] = useState(0)
  // 每次渲染后重量（setState 同值会跳过，不会循环）：项数变了高度也会变
  useLayoutEffect(() => {
    setHeight(surfaceRef.current?.offsetHeight ?? 0)
  })
  let top = anchorRect ? anchorRect.bottom + MENU_GAP : 0
  if (anchorRect && height > 0 && typeof window !== 'undefined') {
    const roomAbove = anchorRect.top - MENU_GAP
    const roomBelow = window.innerHeight - top
    if (roomBelow < height && roomAbove >= height && roomAbove > roomBelow) top = anchorRect.top - MENU_GAP - height
  }
  const left = anchorRect ? (align === 'end' ? anchorRect.right : anchorRect.left) : 0
  // z-index 必须高于 `.hig-window`（hig.css 给它 z-index: 1 压在壁纸上）：菜单是 portal 到窗口外面的，
  // 不抬层级的话整个会被窗口盖住（在聊天窗口工具栏里打开时实测不可见）。低于 .hig-overlay 的 60。
  return (
    <LiquidGlass
      ref={(node: HTMLElement | null) => {
        surfaceRef.current = node
        if (typeof ref === 'function') ref(node)
        else if (ref) ref.current = node
      }}
      as="div"
      className="hig-menu"
      role="menu"
      id={id}
      radius="var(--r-popover)"
      style={{ position: 'fixed', top, left, transform: align === 'end' ? 'translateX(-100%)' : undefined, margin: 0 }}
    >
      {items.map((item, index) => (
        <div key={item.id}>
          {item.separatorBefore ? <div className="hig-menu-separator" role="separator" /> : null}
          <button
            type="button"
            role="menuitem"
            className="hig-menu-item"
            data-focused={index === activeIndex ? 'true' : undefined}
            data-destructive={item.destructive ? 'true' : undefined}
            disabled={item.disabled}
            tabIndex={-1}
            onMouseEnter={() => onHover(index)}
            onClick={() => onSelect(item.id)}
          >
            {item.icon ? <span aria-hidden="true">{item.icon}</span> : null}
            <span>{item.label}</span>
            {item.shortcut ? <span className="hig-menu-shortcut">{item.shortcut}</span> : null}
          </button>
        </div>
      ))}
    </LiquidGlass>
  )
})
