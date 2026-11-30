import { CheckCircle2, Info, XCircle } from 'lucide-react'
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { HigPortal } from './Portal'
import { LiquidGlass } from './LiquidGlass'

/**
 * 顶部悬浮的通知（iOS 的 banner 式 toast）：一块玻璃，标题 + 可选正文，几秒后自己走。
 * 存在模块级 store 里，任何地方都能调 showToast，不用层层传 context。
 */

export type ToastTone = 'default' | 'success' | 'error' | 'info'

export interface ToastItem {
  id: number
  title: ReactNode
  body?: ReactNode
  tone: ToastTone
  duration: number
}

export interface ShowToastInput {
  title: ReactNode
  body?: ReactNode
  tone?: ToastTone
  /** 毫秒，默认 3200。 */
  duration?: number
}

let items: readonly ToastItem[] = []
let counter = 0
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function showToast(input: ShowToastInput): number {
  const id = ++counter
  items = [...items, { id, title: input.title, body: input.body, tone: input.tone ?? 'default', duration: input.duration ?? 3200 }]
  emit()
  return id
}

export function dismissToast(id: number) {
  items = items.filter((item) => item.id !== id)
  emit()
}

export function useToasts(): readonly ToastItem[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => items,
    () => items,
  )
}

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') return <CheckCircle2 size={20} aria-hidden="true" style={{ color: 'var(--sys-green)' }} />
  if (tone === 'error') return <XCircle size={20} aria-hidden="true" style={{ color: 'var(--sys-red)' }} />
  if (tone === 'info') return <Info size={20} aria-hidden="true" style={{ color: 'var(--tint)' }} />
  return null
}

function ToastEntry({ item }: { item: ToastItem }) {
  useEffect(() => {
    const timer = window.setTimeout(() => dismissToast(item.id), item.duration)
    return () => window.clearTimeout(timer)
  }, [item])
  return (
    <LiquidGlass className="hig-toast" radius={22} role="status" onClick={() => dismissToast(item.id)}>
      <ToastIcon tone={item.tone} />
      <span>
        <span className="hig-toast-title">{item.title}</span>
        {item.body ? (
          <span className="hig-toast-body" style={{ display: 'block' }}>
            {item.body}
          </span>
        ) : null}
      </span>
    </LiquidGlass>
  )
}

export function Toaster() {
  const toasts = useToasts()
  if (toasts.length === 0) return null
  return (
    <HigPortal>
      <div className="hig-toasts" aria-live="polite">
        {toasts.map((item) => (
          <ToastEntry key={item.id} item={item} />
        ))}
      </div>
    </HigPortal>
  )
}
