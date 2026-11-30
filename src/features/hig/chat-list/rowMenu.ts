import { useCallback, useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'

const LONG_PRESS_MS = 500

/** 键盘打开上下文菜单的两种按键：Windows 键盘的 ContextMenu 键，或 Shift+F10。 */
export function isContextMenuKey(event: KeyboardEvent): boolean {
  return event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)
}

export interface RowMenuHandlers {
  onContextMenu: (event: MouseEvent<HTMLElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerLeave: () => void
}

/**
 * 让一整行当 Menu 的触发器：右键 / ContextMenu 键 / Shift+F10 / 触屏长按 都能打开。
 * 打开前先把焦点放到行上，Menu 关闭时会把焦点还回来（它记的是打开瞬间的 document.activeElement）。
 * 用法（在 Menu 的 render prop 里）：`{({ toggle }) => <button {...rowMenu(toggle)} />}`。
 */
export function useRowMenuTrigger(): (toggle: () => void) => RowMenuHandlers {
  const timer = useRef<number | null>(null)
  const cancel = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }, [])
  useEffect(() => cancel, [cancel])
  return (toggle) => {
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
        if (event.pointerType !== 'touch') return
        const row = event.currentTarget
        cancel()
        timer.current = window.setTimeout(() => {
          timer.current = null
          open(row)
        }, LONG_PRESS_MS)
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
    }
  }
}
