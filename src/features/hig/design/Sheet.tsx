import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { LiquidGlass } from './LiquidGlass'
import { HigPortal } from './Portal'

/**
 * 表单页 / 警告框（HIG《Sheets》《Alerts》）。
 * - Sheet：一块大玻璃从中间浮起，标题 + 滚动正文 + 右下角按钮。手机上由 CSS 改成从底部升起。
 * - Alert：紧凑玻璃块，按钮用分隔线隔开；竖排时「取消」在上。
 * 两者都挂在 HigPortal 里，Escape 关闭，关掉后焦点回到触发它的元素；Sheet 可用 dismissible={false} 关掉这两条退出路径。
 */

export interface SheetProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  children?: ReactNode
  footer?: ReactNode
  /** 宽度档：默认 460；wide 给内容多的表单。 */
  size?: 'regular' | 'wide'
  /**
   * 默认 true：Escape / 点遮罩关闭。设为 false 后只能由页脚按钮（经 onClose）关闭——
   * 给「只显示一次的凭据」这类必须让用户明确确认已保存的 Sheet 用。
   */
  dismissible?: boolean
}

export function Sheet({ open, onClose, title, children, footer, size = 'regular', dismissible = true }: SheetProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const frame = requestAnimationFrame(() => {
      const first = dialogRef.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-autofocus-skip])')
      first?.focus()
    })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) {
        event.stopPropagation()
        onClose()
      }
      if (event.key === 'Tab') {
        // 简单的焦点圈：Tab 在弹层里绕
        const nodes = dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')
        if (!nodes || nodes.length === 0) return
        const firstNode = nodes[0]
        const lastNode = nodes[nodes.length - 1]
        if (event.shiftKey && document.activeElement === firstNode) {
          event.preventDefault()
          lastNode.focus()
        } else if (!event.shiftKey && document.activeElement === lastNode) {
          event.preventDefault()
          firstNode.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown', onKey)
      previousFocus.current?.focus()
    }
  }, [open, onClose, dismissible])

  if (!open) return null
  return (
    <HigPortal>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 点遮罩关闭；键盘走 Escape */}
      <div className="hig-overlay" onMouseDown={(event) => { if (dismissible && event.target === event.currentTarget) onClose() }}>
        <LiquidGlass as="div" className="hig-sheet" radius={28} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialogRef} style={size === 'wide' ? { width: 'min(640px, 100%)' } : undefined}>
          <div className="hig-sheet-header">
            <h2 id={titleId} className="hig-sheet-title">{title}</h2>
          </div>
          <div className="hig-sheet-body">{children}</div>
          {footer ? <div className="hig-sheet-footer">{footer}</div> : null}
        </LiquidGlass>
      </div>
    </HigPortal>
  )
}

export interface AlertAction {
  label: ReactNode
  /** default = tint 色文字；cancel = 加粗（iOS 的默认按钮）；destructive = 红。 */
  style?: 'default' | 'cancel' | 'destructive'
  onClick?: () => void
}

export interface AlertProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  message?: ReactNode
  actions: readonly AlertAction[]
  /** 三个及以上按钮时竖排（HIG 的规矩）。 */
  vertical?: boolean
}

export function Alert({ open, onClose, title, message, actions, vertical = false }: AlertProps) {
  const titleId = useId()
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previousFocus.current?.focus()
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <HigPortal>
      <div className="hig-overlay" role="presentation">
        <LiquidGlass as="div" className="hig-alert" radius={26} role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
          <div id={titleId} className="hig-alert-title">{title}</div>
          {message ? <div className="hig-alert-message">{message}</div> : null}
          <div className="hig-alert-actions" data-vertical={vertical ? 'true' : undefined}>
            {actions.map((action) => (
              <button
                key={String(action.label)}
                type="button"
                data-destructive={action.style === 'destructive' ? 'true' : undefined}
                data-bold={action.style === 'cancel' ? 'true' : undefined}
                onClick={() => {
                  action.onClick?.()
                  onClose()
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
        </LiquidGlass>
      </div>
    </HigPortal>
  )
}

export interface ConfirmOptions {
  title: ReactNode
  message?: ReactNode
  confirmLabel?: ReactNode
  cancelLabel?: ReactNode
  destructive?: boolean
}

export interface UseConfirmResult {
  /** 弹警告框，resolve true = 用户确认。 */
  confirm: (options: ConfirmOptions) => Promise<boolean>
  /** 必须渲染在组件树里。 */
  dialog: ReactNode
}

export function useConfirm(defaults?: { confirmLabel?: ReactNode; cancelLabel?: ReactNode }): UseConfirmResult {
  const [state, setState] = useState<{ options: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null)
  const confirm = (options: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      setState({ options, resolve })
    })
  const close = (ok: boolean) => {
    state?.resolve(ok)
    setState(null)
  }
  const dialog = state ? (
    <Alert
      open
      onClose={() => close(false)}
      title={state.options.title}
      message={state.options.message}
      actions={
        state.options.destructive
          ? [
              { label: state.options.cancelLabel ?? defaults?.cancelLabel ?? '取消', style: 'cancel' },
              { label: state.options.confirmLabel ?? defaults?.confirmLabel ?? '确认', style: 'destructive', onClick: () => close(true) },
            ]
          : [
              { label: state.options.cancelLabel ?? defaults?.cancelLabel ?? '取消' },
              { label: state.options.confirmLabel ?? defaults?.confirmLabel ?? '确认', style: 'cancel', onClick: () => close(true) },
            ]
      }
    />
  ) : null
  return { confirm, dialog }
}
