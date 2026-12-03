import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { HigPortal } from './Portal'
import { LiquidGlass } from './LiquidGlass'

/**
 * 菜单（HIG《Menus》）：从触发它的控件旁边浮出来的一块玻璃，项 = 图标 + 文字 + 可选快捷键。
 * 用法：
 *   <Menu items={[…]} onSelect={(id) => …}>
 *     {({ open, toggle, triggerProps }) => <IconButton label="更多" {...triggerProps} onClick={toggle} … />}
 *   </Menu>
 * 键盘：上下箭头移动，Enter 选中，Escape 关闭并把焦点还给触发器。
 *
 * 位置：默认从触发器下沿往下展开；下方放不下（会话列表底部几行、手机标签栏上的菜单）且上方
 * 更宽裕时翻到上方（`data-side="top"`，展开动画跟着反向）；水平方向夹在视口内，左右各留 8px。
 * 挂载后量一次，窗口 resize / 可视区域变化（手机软键盘、地址栏收起）时重量，菜单保持打开。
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

export type MenuSide = 'top' | 'bottom'
export type MenuAlign = 'start' | 'end'

export interface MenuProps {
  items: readonly MenuItem[]
  onSelect: (id: string) => void
  children: (props: MenuRenderProps) => ReactNode
  align?: MenuAlign
  className?: string
  /** 锚点（包着触发器的 span）的样式，合并在默认的 `position: relative; display: inline-flex` 之后。
   *  让整行当触发器时传 `{ display: 'flex', width: '100%', minWidth: 0 }`，行就能撑满容器。 */
  anchorStyle?: CSSProperties
  /** 强制展开方向。不传时自动：默认向下，下方放不下且上方更宽裕时向上。 */
  side?: MenuSide
}

export function Menu({ items, onSelect, children, align = 'start', className, anchorStyle, side }: MenuProps) {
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
  }, [open, activeIndex, items, onSelect, close])

  const toggle = () => {
    setOpen((value) => !value)
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }

  return (
    <span ref={anchor} className={['hig-menu-anchor', className ?? ''].filter(Boolean).join(' ')} style={{ position: 'relative', display: 'inline-flex', ...anchorStyle }}>
      {children({ open, toggle, triggerProps: { 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? menuId : undefined } })}
      {open ? (
        <HigPortal>
          {/* portal 出去后没了锚点，所以坐标用 fixed。菜单自己量尺寸、量锚点位置（见 MenuSurface），
              量到之前先按触发器下沿放。 */}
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
            anchorRef={anchor}
            align={align}
            side={side}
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
  anchorRef: RefObject<HTMLElement | null>
  align: MenuAlign
  side: MenuSide | undefined
}

const MENU_GAP = 6
/** 菜单与视口左右边缘至少留出的距离 */
const MENU_EDGE = 8
/** 压到可用高度时的下限：极矮的视口（横屏手机 + 软键盘）里也得有几项可达，其余内部滚动 */
const MENU_MIN_HEIGHT = 96

/** 量出来的落位。`maxHeight` 只在所选方向放不下自然高度时才有值（内部滚动）。 */
interface MenuLayout {
  top: number
  left: number
  side: MenuSide
  maxHeight: number | null
}

interface Viewport {
  top: number
  left: number
  width: number
  height: number
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** 可视区域：有 visualViewport（手机软键盘 / 地址栏收起会改它）就按它算，否则是整个窗口 */
function readViewport(): Viewport {
  const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
  if (viewport && viewport.width > 0 && viewport.height > 0) {
    return { top: viewport.offsetTop, left: viewport.offsetLeft, width: viewport.width, height: viewport.height }
  }
  return { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }
}

/**
 * 碰撞翻转。`anchor` 是触发器的视口坐标，`width` / `height` 是菜单自己的自然尺寸。
 * 水平：贴着触发器（start 对左沿、end 对右沿），再夹进视口，左右各留 MENU_EDGE。
 * 垂直：默认从触发器下沿 + MENU_GAP 往下；下方放不下且上方放得下（或上方更宽裕）就翻到上方；
 * 所选方向还是放不下（强制方向、或两边都紧张）就压到可用高度。
 */
export function computeMenuLayout(anchor: DOMRect, width: number, height: number, align: MenuAlign, forcedSide: MenuSide | undefined): MenuLayout {
  const viewport = readViewport()
  const wantedLeft = align === 'end' ? anchor.right - width : anchor.left
  const left = clamp(wantedLeft, viewport.left + MENU_EDGE, Math.max(viewport.left + MENU_EDGE, viewport.left + viewport.width - MENU_EDGE - width))

  const belowTop = anchor.bottom + MENU_GAP
  const roomBelow = viewport.top + viewport.height - belowTop
  const roomAbove = anchor.top - MENU_GAP - viewport.top
  let side: MenuSide = 'bottom'
  if (forcedSide) {
    side = forcedSide
  } else if (roomBelow < height && (roomAbove >= height || roomAbove > roomBelow)) {
    side = 'top'
  }

  const room = side === 'top' ? roomAbove : roomBelow
  const maxHeight = height > room ? Math.max(room, MENU_MIN_HEIGHT) : null
  const top = side === 'top' ? anchor.top - MENU_GAP - (maxHeight ?? height) : belowTop
  return { top, left, side, maxHeight }
}

const sameLayout = (a: MenuLayout, b: MenuLayout) => a.top === b.top && a.left === b.left && a.side === b.side && a.maxHeight === b.maxHeight

const MenuSurface = forwardRef<HTMLElement, MenuSurfaceProps>(function MenuSurface({ id, items, activeIndex, onHover, onSelect, anchorRef, align, side }, ref) {
  const surfaceRef = useRef<HTMLElement | null>(null)
  const [layout, setLayout] = useState<MenuLayout | null>(null)

  const measure = useCallback(() => {
    const surface = surfaceRef.current
    const anchor = anchorRef.current
    if (!surface || !anchor) return
    // 高度要的是自然高度：被 maxHeight 压过之后 offsetHeight 是压后的，scrollHeight 仍是内容高度
    const height = Math.max(surface.offsetHeight, surface.scrollHeight || 0)
    const next = computeMenuLayout(anchor.getBoundingClientRect(), surface.offsetWidth, height, align, side)
    // 同值返回旧对象：setState 同值会跳过，不会因为每次渲染都重量而循环
    setLayout((prev) => (prev && sameLayout(prev, next) ? prev : next))
  }, [anchorRef, align, side])

  // 挂载后先按触发器下沿渲染，量到自己的尺寸后再定最终位置：layout effect 里的 setState 在
  // 浏览器绘制前就同步重渲染完，不会闪。项数变了高度也会变，所以每次渲染后都重量。
  useLayoutEffect(() => {
    measure()
  })

  // 窗口尺寸 / 可视区域变化时重新定位，菜单不关：Sheet、Toaster 都是 CSS 定位、视口变了自然
  // 跟着走，菜单是 JS 算坐标的，这里补上同样的效果。
  useEffect(() => {
    const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
    window.addEventListener('resize', measure)
    viewport?.addEventListener('resize', measure)
    viewport?.addEventListener('scroll', measure)
    return () => {
      window.removeEventListener('resize', measure)
      viewport?.removeEventListener('resize', measure)
      viewport?.removeEventListener('scroll', measure)
    }
  }, [measure])

  // 量之前（首帧）先按触发器下沿放；end 对齐先靠 translateX 兜一下，量到宽度后改成精确的 left
  const anchorRect = anchorRef.current?.getBoundingClientRect() ?? null
  const style: CSSProperties = {
    position: 'fixed',
    top: layout?.top ?? (anchorRect ? anchorRect.bottom + MENU_GAP : 0),
    left: layout?.left ?? (anchorRect ? (align === 'end' ? anchorRect.right : anchorRect.left) : 0),
    margin: 0,
  }
  if (!layout && align === 'end') style.transform = 'translateX(-100%)'
  if (layout?.maxHeight != null) {
    style.maxHeight = layout.maxHeight
    style.overflowY = 'auto'
  }
  // z-index 必须高于 `.hig-window`（hig.css 给它 z-index 1 压在壁纸上）：菜单是 portal 到窗口外面的，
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
      data-side={layout?.side ?? side ?? 'bottom'}
      radius="var(--r-popover)"
      style={style}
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
