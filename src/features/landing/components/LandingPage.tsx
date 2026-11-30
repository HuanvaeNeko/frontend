'use client'

import { useI18n } from '@/i18n/I18nProvider'
import LandingGsapOrchestrator from './LandingGsapOrchestrator'
import LandingControls from './LandingControls'
import HeroActions from './HeroActions'
import FeaturesSection from './FeaturesSection'
import DownloadCenter from './DownloadCenter'
import { domAnimation, LazyMotion } from 'motion/react'

export default function LandingPage() {
  const { t } = useI18n()
  // 版权年份跟着当前时间走，不再写死 2024；年份在服务端和客户端几乎总是相同，
  // 只有跨年那一瞬间会出现 hydration 文本不一致（React 只做文本替换，无副作用）。
  const year = new Date().getFullYear()

  return (
    <main
      id="top"
      className="relative h-full w-full overflow-y-auto overflow-x-hidden bg-slate-50 selection:bg-sky-200/40 dark:bg-slate-950 dark:selection:bg-sky-500/30"
    >
      {/*
       * 落地页里的组件动画走 m.* + domAnimation：按需特性比完整的 motion 组件小一半多，首屏不为用不到的
       * 拖拽 / 布局投影买单。strict 之下再写 motion.* 会在开发期直接报错，不会悄悄把整包又拉回来。
       */}
      <LazyMotion features={domAnimation} strict>
        <LandingGsapOrchestrator />
        <LandingControls />

        {/* Hero Section */}
        <section className="relative mx-auto flex w-full max-w-7xl flex-col items-center px-6 pt-32 sm:px-10 sm:pt-48 lg:px-12">
          <div data-gsap="hero-orb" className="pointer-events-none absolute -top-[24%] left-1/2 h-[560px] w-[560px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.12),transparent_65%)] blur-3xl dark:bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.1),transparent_65%)]" />
        
          <div data-gsap="hero-badge" className="relative mb-6 rounded-full border border-sky-200/60 bg-white/50 px-3 py-1 text-xs font-medium tracking-[0.16em] text-sky-600 backdrop-blur-md dark:border-sky-800/40 dark:bg-slate-900/40 dark:text-sky-400">
            HUANVAE INTELLIGENCE
          </div>

          <h1 data-gsap="hero-title" className="relative max-w-4xl text-balance text-center text-5xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-7xl lg:text-[5.4rem]">
            {t('landing.hero.title')}
          </h1>

          <p data-gsap="hero-description" className="relative mt-8 max-w-2xl text-center text-lg leading-8 text-slate-600 dark:text-slate-300 sm:text-xl">
            {t('landing.hero.description')}
          </p>

          <HeroActions />
        </section>

        {/* Sections */}
        <div className="mt-24 space-y-24 sm:mt-32 sm:space-y-32">
          <FeaturesSection />
          <DownloadCenter />
        </div>

        <footer className="mt-24 border-t border-slate-200/60 bg-white/40 py-12 text-center text-sm text-slate-500 backdrop-blur-sm dark:border-slate-800/60 dark:bg-slate-950/30 dark:text-slate-400">
          <p>{t('landing.footer.copyright', { year })}</p>
        </footer>
      </LazyMotion>
    </main>
  )
}
