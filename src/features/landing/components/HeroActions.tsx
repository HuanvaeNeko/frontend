'use client'

import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import AppLink from '@/components/common/AppLink'
import { useAuthStore } from '@/features/auth/store/authStore'
import { ROUTES } from '@/lib/routes'
import { useI18n } from '@/i18n/I18nProvider'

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
      <AppLink
        href={openAppHref}
        data-magnetic
        className="group relative inline-flex min-h-11 items-center gap-2 overflow-hidden rounded-2xl border border-slate-900 bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 sm:px-6"
      >
        <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,0.18),transparent_45%)] opacity-70 transition group-hover:translate-x-3" />
        <span className="relative">{t('landing.actions.openApp')}</span>
        <ArrowRight size={16} className="relative" />
      </AppLink>
      <AppLink
        href={ROUTES.downloads}
        data-magnetic
        className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-slate-300 bg-white/80 px-4 py-3 text-sm font-semibold text-slate-800 backdrop-blur transition hover:-translate-y-0.5 hover:border-slate-400 sm:px-6"
      >
        {t('landing.actions.download')} <ArrowRight size={16} />
      </AppLink>
      <span className="hidden rounded-xl border border-slate-200/80 bg-white/65 px-3 py-2 text-xs tracking-[0.14em] text-slate-500 dark:border-slate-700 dark:bg-slate-900/55 dark:text-slate-400 sm:inline-flex">
        RESPONSE FIELD ACTIVE
      </span>
    </div>
  )
}
