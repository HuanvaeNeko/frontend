'use client'

import { useEffect, useState, type PointerEvent, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { motion, useMotionValue, useReducedMotion, useSpring, type MotionProps } from 'motion/react'
import AppLink, { type AppLinkProps } from '@/components/common/AppLink'
import { useAuthStore } from '@/features/auth/store/authStore'
import { ROUTES } from '@/lib/routes'
import { useI18n } from '@/i18n/I18nProvider'

// AppLink 是普通函数组件；React 19 里 ref 就是普通 prop，会随 {...rest} 原样传到 <Link>，
// 所以 Motion 能拿到真实 DOM 来写 transform，不需要改 AppLink。
const MotionAppLink = motion.create(AppLink)

// CSS 过渡只留给颜色 / 阴影 / hover 上浮；transform 归 Motion 管（弹簧每帧写内联 transform，
// 再叠一层 CSS transition 会拖影）。Tailwind 的 `transition` 默认包含 transform，所以这里显式列。
const LINK_TRANSITION =
  'transition-[color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,translate] duration-150 ease-out'

/**
 * hero 两个 CTA 的指针微交互（磁吸 + 按下回弹）交给 Motion：
 * 这是组件自身的手势反馈，跟着组件生命周期走，用 useMotionValue + useSpring 直接驱动，
 * 不需要像以前那样由 GSAP 在全局按 data-magnetic 选 DOM。
 */
// Motion 自带一套与 DOM 同名但形参不同的事件（onAnimationStart、onDragStart…），直接和 <a> 的 props 交叉会类型冲突。
// 这里只透传链接本身的属性，凡是你 MotionProps 里有的 key（style、children 除外）一律不透传。
type MagneticLinkProps = Omit<AppLinkProps, keyof MotionProps | 'children'> & {
  children: ReactNode
}

function MagneticLink({ children, ...props }: MagneticLinkProps) {
  const reduceMotion = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const sx = useSpring(x, { stiffness: 320, damping: 22, mass: 0.6 })
  const sy = useSpring(y, { stiffness: 320, damping: 22, mass: 0.6 })

  const onPointerMove = (event: PointerEvent<HTMLAnchorElement>) => {
    if (reduceMotion) return
    const rect = event.currentTarget.getBoundingClientRect()
    x.set((event.clientX - rect.left - rect.width / 2) * 0.16)
    y.set((event.clientY - rect.top - rect.height / 2) * 0.16)
  }

  const onPointerLeave = () => {
    x.set(0)
    y.set(0)
  }

  return (
    <MotionAppLink
      {...props}
      style={{ x: sx, y: sy }}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      whileTap={reduceMotion ? undefined : { scale: 0.97 }}
    >
      {children}
    </MotionAppLink>
  )
}

export default function HeroActions() {
  const { t } = useI18n()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    const hasHydrated = useAuthStore.persist.hasHydrated()
    if (hasHydrated) {
      setIsHydrated(true)
      return
    }

    const unsubscribe = useAuthStore.persist.onFinishHydration(() => {
      setIsHydrated(true)
    })

    return unsubscribe
  }, [])

  // 两个 CTA 都是真正的 <a>：SSR 出来就带 href，hydration 之前（生产实测桌面冷启动 ~2.2 s、
  // 限速移动端 ~4.1 s）点击也能整页跳转，而不是像 <button onClick> 那样点了没反应。
  // 「立即体验」默认指向登录页，只有 auth store 完成 rehydrate 且已登录才换成 /app/chat：
  // 只换 href 不换文案/样式。默认值选登录页是因为它自己会把已登录用户转去 /app/chat，
  // 而未登录直接点 /app/chat 会被 ProtectedRoute 再弹回登录页（多一跳）。
  const openAppHref = isHydrated && isAuthenticated ? ROUTES.app.chat : ROUTES.auth.login

  return (
    <div data-gsap="hero-actions" className="mt-9 flex flex-wrap items-center gap-2 sm:gap-3">
      <MagneticLink
        href={openAppHref}
        className={`group relative inline-flex min-h-11 items-center gap-2 overflow-hidden rounded-2xl border border-slate-900 bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:-translate-y-0.5 hover:bg-slate-800 sm:px-6 ${LINK_TRANSITION}`}
      >
        <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,0.18),transparent_45%)] opacity-70 transition group-hover:translate-x-3" />
        <span className="relative">{t('landing.actions.openApp')}</span>
        <ArrowRight size={16} className="relative" />
      </MagneticLink>
      <MagneticLink
        href={ROUTES.downloads}
        className={`inline-flex min-h-11 items-center gap-2 rounded-2xl border border-slate-300 bg-white/80 px-4 py-3 text-sm font-semibold text-slate-800 backdrop-blur hover:-translate-y-0.5 hover:border-slate-400 sm:px-6 ${LINK_TRANSITION}`}
      >
        {t('landing.actions.download')} <ArrowRight size={16} />
      </MagneticLink>
      <span className="hidden rounded-xl border border-slate-200/80 bg-white/65 px-3 py-2 text-xs tracking-[0.14em] text-slate-500 transition hover:border-sky-300 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-900/55 dark:text-slate-400 dark:hover:border-sky-700 sm:inline-flex">
        RESPONSE FIELD ACTIVE
      </span>
    </div>
  )
}
