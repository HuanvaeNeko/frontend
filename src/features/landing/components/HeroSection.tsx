'use client'

import { useEffect, useMemo, type CSSProperties } from 'react'
import { ArrowRight } from 'lucide-react'
import { AppLink } from '@/components/common/AppLink'
import { Text, } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import type { LatestRelease } from '@/lib/releases/types'
import { ROUTES } from '@/lib/routes'
import ConstellationCanvas from './constellation/ConstellationCanvas'
import { useIsDark } from './useIsDark'
import { useOpenAppHref } from './useOpenAppHref'
import { useReduceMotion } from './useReduceMotion'
import ShowcaseWindow from '../showcase/ShowcaseWindow'

/** 首屏文案的入场延迟：CSS keyframes 配 animation-fill-mode: backwards，SSR 出来的内容不会先隐掉再出现。 */
const delay = (ms: number) => ({ '--landing-delay': `${ms}ms` }) as CSSProperties

/**
 * 星空的「出场进度」：挂载后用一个 rAF 补间把 progress 从 0 推到 1，ConstellationCanvas 每帧读它作画。
 * 不是滚动驱动的（首屏星空只和「页面打开了」有关），所以不走 useScrollDrive，也就不需要 GSAP。
 * 减少动态效果时直接恒为 1：画出完成态的静态星空。
 */
function useHeroDrive(reduceMotion: boolean): { progress: number } {
  const drive = useMemo(() => ({ progress: reduceMotion ? 1 : 0 }), [reduceMotion])

  useEffect(() => {
    if (reduceMotion) {
      drive.progress = 1
      return
    }
    const duration = 1600
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      // easeOutCubic：前几百毫秒长得快，之后慢慢收尾
      const eased = 1 - (1 - t) ** 3
      drive.progress = eased
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [drive, reduceMotion])

  return drive
}

/**
 * 首屏：左边是文案 + 两个按钮，右边是产品窗口（服务端渲染出来的聊天场景）和它背后的星空。
 * 文案用 CSS keyframes 入场（backwards 填充 + ≤ 400ms 的延迟），窗口本身就是首屏内容，不做飞入。
 */
export default function HeroSection({
  release,
  changelogHref,
}: {
  release: LatestRelease | null
  changelogHref: string
}) {
  const { t, locale } = useI18n()
  const openAppHref = useOpenAppHref()
  const reduceMotion = useReduceMotion()
  const isDark = useIsDark()
  const drive = useHeroDrive(reduceMotion)

  // 日期按 UTC 格式化：服务端（边缘节点）和浏览器算出来的要一样，否则水合会报文本不一致
  const releaseDate = release?.publishedAt
    ? new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(release.publishedAt))
    : ''

  return (
    <section className="landing-hero" aria-labelledby="landing-hero-title">
      <div className="landing-hero-inner">
        <div className="landing-hero-copy">
          {release ? (
            <a className="hig-glass landing-release-pill landing-rise" href={changelogHref} target="_blank" rel="noreferrer" style={delay(0)}>
              <span className="landing-release-dot" aria-hidden="true" />
              <Text variant="callout">
                {t('landing.hero.releasePill', { version: release.version, date: releaseDate })}
              </Text>
              <ArrowRight size={13} strokeWidth={2} aria-hidden />
            </a>
          ) : null}
          <Text as="h1" variant="largetitle" id="landing-hero-title" className="landing-hero-title landing-rise" style={delay(60)}>
            {t('landing.hero.title')}
          </Text>
          <Text as="p" variant="body" tone="secondary" className="landing-hero-desc landing-rise" style={delay(120)}>
            {t('landing.hero.description')}
          </Text>
          <div className="landing-hero-ctas landing-rise" style={delay(180)}>
            <AppLink href={openAppHref} className="hig-btn hig-pressable" data-style="prominent" data-size="xlarge">
              {t('landing.hero.openApp')}
            </AppLink>
            <AppLink href={ROUTES.downloads} className="hig-btn hig-pressable" data-style="prominentGlass" data-size="xlarge">
              {t('landing.hero.download')}
            </AppLink>
          </div>
          <Text as="p" variant="footnote" tone="secondary" className="landing-hero-platforms landing-rise" style={delay(240)}>
            {t('landing.hero.platforms')}
          </Text>
        </div>
        <div className="landing-hero-stage">
          <ConstellationCanvas drive={drive} isDark={isDark} enableMotion={!reduceMotion} className="landing-hero-constellation" />
          <div className="landing-hero-window landing-rise" style={delay(120)}>
            <ShowcaseWindow scene="chat" animate />
          </div>
        </div>
      </div>
    </section>
  )
}
