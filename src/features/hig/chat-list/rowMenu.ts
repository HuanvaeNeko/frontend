import { useCallback, useEffect, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'

/** 长按多久算「打开菜单」（触屏）。 */
export const LONG_PRESS_MS = 500

/** 键盘上能唤出上下文菜单的按键：Menu 键 / Shift+F10。 */
export function isContextMenuKey(event: KeyboardEvent<HTMLElement>): boolean {
  return event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)
}

export interface RowMenuHandlers {
  onContextMenu: (event: MouseEvent<HTMLElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerLeave: () => void
  /**
   * 行自己的点击行为。长按打开菜单后浏览器仍会补一个 click，这里把它吞掉，
   * 否则手机上长按弹菜单的同时行也被点进了会话。`onClick` 不传时只做吞 click。
   * 事件参数可选：设计系统的 `Row` 只给 `onClick()` 不传事件，原生 button 才有事件可拦。
   */
  onClick: (event?: MouseEvent<HTMLElement>) => void
}

/**
 * 行上「右键 / 键盘菜单键 / 触屏长按」唤出菜单的一组事件处理器。
 *
 * - 长按计时在 window 的 scroll（捕获阶段，任何可滚动容器都算）时取消：手指按下后开始滑动列表，
 *   500ms 到了也不该在半路弹出菜单。
 * - 长按真的触发了，就记一笔，紧跟而来的那个 click 不再当作「点行」。
 */
export function useRowMenuTrigger(): (toggle: () => void, onClick?: () => void) => RowMenuHandlers {
  const timer = useRef<number | null>(null)
  const longPressed = useRef(false)

  const cancel = useCallback(() => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    timer.current = null
  }, [])

  useEffect(() => {
    const stop = () => cancel()
    window.addEventListener('scroll', stop, { capture: true, passive: true })
    return () => {
      stop()
      window.removeEventListener('scroll', stop, { capture: true })
    }
  }, [cancel])

  return (toggle, onClick) => {
    const open = (row: HTMLElement) => {
      cancel()
      row.focus()
      toggle()
    }
    return {
      onContextMenu: (event) => {
        event.preventDefault()
        open(event.currentTarget)
      },
      onKeyDown: (event) => {
        if (!isContextMenuKey(event)) return
        event.preventDefault()
        open(event.currentTarget)
      },
      onPointerDown: (event) => {
        // 新的一次按下：上一轮长按的标记作废
        longPressed.current = false
        if (event.pointerType !== 'touch') return
        cancel()
        const row = event.currentTarget
        timer.current = window.setTimeout(() => {
          timer.current = null
          longPressed.current = true
          open(row)
        }, LONG_PRESS_MS)
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onClick: (event) => {
        if (longPressed.current) {
          longPressed.current = false
          event?.preventDefault()
          event?.stopPropagation()
          return
        }
        onClick?.()
      },
    }
  }
}
