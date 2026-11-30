import type { ReactNode } from 'react'

/** 头像：有图用图，没图用名字首字。 */
export function Avatar({ name, src, size = 36, className, children }: { name: string; src?: string | null; size?: number; className?: string; children?: ReactNode }) {
  const initial = (name ?? '').trim().charAt(0) || '?'
  return (
    <span className={['hig-avatar', className ?? ''].filter(Boolean).join(' ')} style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} aria-hidden="true">
      {src ? <img src={src} alt="" draggable={false} /> : initial}
      {children}
    </span>
  )
}

/** 徽标：未读数。0 不显示。 */
export function Badge({ count, variant = 'tint', max = 99, className }: { count: number; variant?: 'neutral' | 'tint'; max?: number; className?: string }) {
  if (count <= 0) return null
  return (
    <span className={['hig-badge', className ?? ''].filter(Boolean).join(' ')} data-variant={variant}>
      {count > max ? `${max}+` : count}
      <span className="sr-only"> 条未读</span>
    </span>
  )
}

export function Dot({ color, className }: { color?: string; className?: string }) {
  return <span className={['hig-dot', className ?? ''].filter(Boolean).join(' ')} style={color ? { background: color } : undefined} aria-hidden="true" />
}
