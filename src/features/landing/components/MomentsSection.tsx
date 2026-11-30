'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { Text } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import ShowcaseWindow, { type ShowcaseScene } from '../showcase/ShowcaseWindow'
import { useMediaQuery } from './useMediaQuery'
import { useReduceMotion } from './useReduceMotion'
import { useScrollDrive } from './useScrollDrive'

/** 四个「时刻」和它们对应的窗口场景，顺序即滚动顺序。 */
export const MOMENT_SCENES: readonly ShowcaseScene[] = ['chat', 'meeting', 'ai', 'sync']

/**
 * 把 0 → 1 的滚动进度切成 count 等份，返回当前该停在第几段。
 *
 * 带一点迟滞（hysteresis）：进度在段边界附近来回抖动时不切换，只有越过边界 hysteresis 之外才换段，
 * 否则滚动条停在某条边界上时窗口会一直来回闪。
 */
export function bandFor(progress: number, current: number, count: number, hysteresis = 0.02): number {
  if (count <= 1) return 0
  const clamped = Math.min(1, Math.max(0, progress))
  const target = Math.min(count - 1, Math.floor(clamped * count))
  if (target === current) return current
  const boundary = target > current ? (current + 1) / count : current / count
  const overshoot = target > current ? clamped - boundary : boundary - clamped
  return overshoot >= hysteresis ? target : current
}

/**
 * 功能区的两种布局，挂载后才决定（SSR 和首帧一律是堆叠，两端一致）：
 * - pinned（桌面 ≥ 1024 且允许动效）：左边四步文案、右边窗口都 sticky 钉住，整段 340dvh，
 *   滚动进度（useScrollDrive，GSAP 只在这一处出现）切成四段，走到哪一段就切到哪个场景；
 * - stacked（手机 / 平板 / 减少动态效果）：四张卡片各自带一个小窗口，场景固定，滚动到时淡入。
 */
export default function MomentsSection() {
  const { t } = useI18n()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const reduceMotion = useReduceMotion()
  const pinned = desktop && !reduceMotion
  const [active, setActive] = useState(0)

  const { ref } = useScrollDrive<HTMLElement>({
    start: 'top top',
    end: 'bottom bottom',
    scrub: 0.5,
    enabled: pinned,
    onUpdate: (progress) => setActive((current) => bandFor(progress, current, MOMENT_SCENES.length)),
  })

  const steps = MOMENT_SCENES.map((scene, index) => ({
    scene,
    number: String(index + 1).padStart(2, '0'),
    title: t(`landing.moments.${scene}.title`),
    description: t(`landing.moments.${scene}.description`),
  }))

  return (
    <section
      id="features"
      ref={ref}
      className="landing-moments"
      data-layout={pinned ? 'pinned' : 'stacked'}
      aria-labelledby="landing-moments-title"
    >
      {pinned ? (
        <div className="landing-moments-pin">
          <div className="landing-moments-copy">
            <Text as="h2" variant="title1" id="landing-moments-title" className="landing-kicker">
              {t('landing.moments.kicker')}
            </Text>
            <ol className="landing-steps">
              {steps.map((step, index) => (
                <li key={step.scene} className="landing-step" data-active={index === active ? 'true' : undefined}>
                  <span className="landing-step-badge">
                    <Text variant="caption">{step.number}</Text>
                  </span>
                  <div className="landing-step-text">
                    <Text variant="title2" as="h3">
                      {step.title}
                    </Text>
                    <Text variant="body" tone="secondary" as="p">
                      {step.description}
                    </Text>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="landing-moments-stage">
            <ShowcaseWindow scene={MOMENT_SCENES[active] ?? 'chat'} animate />
          </div>
        </div>
      ) : (
        <StackedMoments steps={steps} kicker={t('landing.moments.kicker')} reduceMotion={reduceMotion} />
      )}
    </section>
  )
}

interface StackedStep {
  scene: ShowcaseScene
  number: string
  title: string
  description: string
}

/**
 * 堆叠布局：标题 + 四张卡片（文案在上、小窗口在下），滚动到时淡入。
 * 淡入用 IntersectionObserver 加 data-revealed，过渡交给 CSS；不做 IO 之前不隐藏任何东西：
 * data-reveal-armed 也在挂载后的 layout effect 里才打上，而且同时在视口里的卡片会在同一帧被标记，
 * 所以 SSR 出来的内容不会先隐掉再出现。
 */
function StackedMoments({ steps, kicker, reduceMotion }: { steps: StackedStep[]; kicker: string; reduceMotion: boolean }) {
  const listRef = useRefWithReveal(reduceMotion)

  return (
    <div className="landing-moments-stack">
      <Text as="h2" variant="title1" id="landing-moments-title" className="landing-kicker">
        {kicker}
      </Text>
      <ol className="landing-cards" ref={listRef}>
        {steps.map((step) => (
          <li key={step.scene} className="landing-card" data-reveal>
            <div className="landing-card-copy">
              <span className="landing-step-badge">
                <Text variant="caption">{step.number}</Text>
              </span>
              <Text variant="title2" as="h3">
                {step.title}
              </Text>
              <Text variant="body" tone="secondary" as="p">
                {step.description}
              </Text>
            </div>
            <ShowcaseWindow scene={step.scene} variant="card" animate={!reduceMotion} className="landing-card-window" />
          </li>
        ))}
      </ol>
    </div>
  )
}

function useRefWithReveal(reduceMotion: boolean) {
  const ref = useRef<HTMLOListElement | null>(null)

  useLayoutEffect(() => {
    const list = ref.current
    if (!list) return
    // 减少动态效果 / 没有 IO：什么都不藏。reduceMotion 可能在挂载后才翻成 true，所以顺手把已 arm 的标记撤掉
    if (reduceMotion || typeof IntersectionObserver === 'undefined') {
      list.removeAttribute('data-reveal-armed')
      return
    }
    const scroller = list.closest<HTMLElement>('#top')
    const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-reveal]'))
    if (cards.length === 0) return

    // 先把已经看得见的标上，再 arm 列表：顺序不能反，否则首帧会闪一下
    const viewTop = scroller ? scroller.getBoundingClientRect().top : 0
    const viewBottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight
    const pending: HTMLElement[] = []
    for (const card of cards) {
      const rect = card.getBoundingClientRect()
      if (rect.top < viewBottom && rect.bottom > viewTop) {
        card.setAttribute('data-revealed', 'true')
      } else {
        pending.push(card)
      }
    }
    list.setAttribute('data-reveal-armed', 'true')

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-revealed', 'true')
            observer.unobserve(entry.target)
          }
        }
      },
      { root: scroller, rootMargin: '0px 0px -8% 0px', threshold: 0.1 },
    )
    for (const card of pending) observer.observe(card)
    return () => {
      observer.disconnect()
      list.removeAttribute('data-reveal-armed')
    }
  }, [reduceMotion])

  return ref
}
