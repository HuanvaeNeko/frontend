'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { buttonVariants } from '@/components/ui/button'
import { ROUTES } from '@/lib/routes'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { useI18n } from '@/i18n/I18nProvider'
import { backdropBlockedByDevice } from '@/lib/deviceCapability'
import ConstellationCanvas from './constellation/ConstellationCanvas'
import ConstellationFallback from './constellation/ConstellationFallback'
import { TapLink } from './MotionAppLink'
import { useIsDark } from './useIsDark'
import { useScrollDrive } from './useScrollDrive'

/**
 * 下载区两个按钮和 hero 的 CTA 同一口径：真正的 <a>，SSR 出来就带 href，hydration 之前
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

/** 面板背后那层图：能跑 p5 的设备用 canvas，受限设备退回 SVG 静帧 */
function PanelBackdrop({ drive, isDark, enableMotion }: { drive: { progress: number }; isDark: boolean; enableMotion: boolean }) {
  const reduceMotion = useReducedMotion()
  const [canvasReady, setCanvasReady] = useState(false)
  // 设备能力只有到客户端才知道：首帧按「能跑」渲染（SSR 的 HTML 里本来就没有 canvas），挂载后再决定退不退回
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    setFallback(backdropBlockedByDevice())
  }, [])

  if (fallback) return <ConstellationFallback isDark={isDark} />

  return (
    // 第一帧画出来之前不露面：p5 加载、建画布期间面板就是干净的渐变，不会闪一下空白画布
    <motion.div
      className="absolute inset-0"
      initial={false}
      animate={{ opacity: canvasReady ? 1 : 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.9, ease: 'easeOut' }}
    >
      <ConstellationCanvas
        drive={drive}
        isDark={isDark}
        enableMotion={enableMotion}
        onReady={() => setCanvasReady(true)}
      />
    </motion.div>
  )
}

export default function DownloadCenter() {
  const { t } = useI18n()
  const isDark = useIsDark()
  const animationsEnabled = useSettingsStore((state) => state.animationsEnabled)
  const reduceMotion = useReducedMotion()
  // 进度 0（面板顶到视口 90%）→ 1（面板中心到视口 55%）：星座在 CTA 还在屏幕中段时就已成形
  const { ref: panelRef, drive } = useScrollDrive<HTMLDivElement>({ start: 'top 90%', end: 'center 55%', scrub: 0.6 })

  return (
    <section id="download" className="mx-auto w-full max-w-4xl px-6 pb-24 text-center sm:px-10">
      <div
        ref={panelRef}
        data-reveal
        className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-b from-sky-500/10 to-transparent p-12 sm:p-20"
      >
        <PanelBackdrop drive={drive} isDark={isDark} enableMotion={animationsEnabled && !reduceMotion} />
        <div className="relative">
          <h2 className="mb-6 text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
            {t('landing.hero.title')}
          </h2>
          <p className="mx-auto mb-10 max-w-2xl text-lg text-slate-600 dark:text-slate-300">
            {t('landing.hero.description')}
          </p>

          <DownloadActions />
        </div>
      </div>
    </section>
  )
}
