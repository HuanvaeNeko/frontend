'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { ROUTES } from '@/lib/routes'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useI18n } from '@/i18n/I18nProvider'
import { TapLink } from './MotionAppLink'

/**
 * 下载区的两个按钮和 hero 的 CTA 一样，都是真正的 <a>：SSR 出来就带 href，hydration 之前
 * 点得到；按下回弹交给 Motion（TapLink）。样式沿用 buttonVariants，视觉不变。
 */
function DownloadActions() {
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

  const openAppHref = isHydrated && isAuthenticated ? ROUTES.app.chat : ROUTES.auth.login

  return (
    <div className="flex flex-wrap justify-center gap-4">
      <TapLink
        href={ROUTES.downloads}
        className={buttonVariants({
          size: 'lg',
          // buttonVariants 自带的 transition-all 包含 transform，会和 Motion 的按下动画打架，这里只过渡颜色和阴影
          className:
            'h-12 rounded-full px-8 text-base transition-[color,background-color,border-color,opacity,box-shadow]',
        })}
      >
        {t('landing.actions.download')} <ArrowUpRight className="ml-2 h-5 w-5" />
      </TapLink>
      <TapLink
        href={openAppHref}
        className={buttonVariants({
          variant: 'outline',
          size: 'lg',
          className:
            'h-12 rounded-full border-slate-300 bg-transparent px-8 text-base transition-[color,background-color,border-color,opacity,box-shadow] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
        })}
      >
        {t('landing.actions.openApp')}
      </TapLink>
    </div>
  )
}

export default function DownloadCenter() {
  const { t } = useI18n()

  return (
    <section id="download" className="mx-auto w-full max-w-4xl px-6 pb-24 text-center sm:px-10">
      <div
        data-reveal
        className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-b from-sky-500/10 to-transparent p-12 sm:p-20"
      >
        <h2 className="mb-6 text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
          {t('landing.hero.title')}
        </h2>
        <p className="mx-auto mb-10 max-w-2xl text-lg text-slate-600 dark:text-slate-300">
          {t('landing.hero.description')}
        </p>

        <DownloadActions />
      </div>
    </section>
  )
}
