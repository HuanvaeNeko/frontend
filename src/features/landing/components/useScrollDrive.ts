'use client'

import { useEffect, useMemo, useRef } from 'react'

/** 由滚动驱动的进度：0 → 1。消费方拿它画图形，不关心滚动是怎么来的。 */
export interface ScrollDrive {
  progress: number
}

export interface ScrollDriveOptions {
  /** ScrollTrigger 的起点 / 终点，写法和 GSAP 一致（相对滚动容器视口），默认覆盖「元素穿过整个视口」 */
  start?: string
  end?: string
  /** scrub：数字 = 滚动停下后用几秒追上；true = 立刻 */
  scrub?: number | boolean
  /** 滚动更新进度时的回调（例如拿进度去切场景）。和 progress 一样不是 state，不会触发重渲染。 */
  onUpdate?: (progress: number) => void
  /** 关掉后不加载 GSAP、不绑定滚动（例如布局退化成手机堆叠时）。 */
  enabled?: boolean
}

/** 落地页真正的滚动容器是 <main id="top">，不是 window。 */
export function resolveLandingScroller(root: ParentNode = document): HTMLElement | null {
  return root.querySelector<HTMLElement>('#top')
}

/** 系统开了「减少动态效果」，或界面里关了「界面动画」（root 上有 reduce-motion 类）都算。 */
export function landingMotionDisabled(root: HTMLElement = document.documentElement): boolean {
  if (typeof document === 'undefined') return false
  if (root.classList.contains('reduce-motion')) return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 把「某个元素滚过视口的过程」变成一个 0 → 1 的进度对象，交给别人按进度作画。
 *
 * 这是 GSAP + ScrollTrigger 在落地页的职责边界：只负责跟滚动有关的编排。
 * 进度写在一个可变对象上（不是 state），滚动时每帧改 progress 不会触发 React 重渲染，
 * 消费方在自己的绘制循环里读它（见 ConstellationCanvas）。
 *
 * 减少动态效果时 progress 直接恒为 1：消费方据此画出「完成态」的一帧静态图。
 * 这个判断做在 progress 的 getter 里（而不是 effect 里赋值一次），因为消费方是子组件、
 * 它的 effect 先于本 hook 所在组件的 effect 执行——首帧去读 progress 时必须已经是 1。
 */
export function useScrollDrive<T extends HTMLElement>(options: ScrollDriveOptions = {}) {
  const { start = 'top bottom', end = 'bottom top', scrub = 0.6, onUpdate, enabled = true } = options
  const ref = useRef<T | null>(null)
  const drive = useMemo<ScrollDrive>(() => {
    let current = 0
    return Object.defineProperty({}, 'progress', {
      enumerable: true,
      get: () => (landingMotionDisabled() ? 1 : current),
      set: (value: number) => {
        current = value
      },
    }) as ScrollDrive
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled || landingMotionDisabled()) return

    let active = true
    let dispose: (() => void) | null = null

    void (async () => {
      const [gsapModule, scrollTriggerModule] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      if (!active) return

      const gsap = gsapModule.default
      const ScrollTrigger = scrollTriggerModule.ScrollTrigger
      gsap.registerPlugin(ScrollTrigger)

      // scroller 显式写在触发器上，不依赖 LandingGsapOrchestrator 设置的全局 defaults，
      // 这样这个 hook 在别的页面也能直接用。
      // onUpdate 挂在补间上而不是 ScrollTrigger 上：scrub 有平滑时，滚动事件只触发一次，
      // 而 progress 是随后几十帧才追上的——挂在触发器上会永远慢半拍。
      const tween = gsap.to(drive, {
        progress: 1,
        ease: 'none',
        onUpdate: onUpdate ? () => onUpdate(drive.progress) : undefined,
        scrollTrigger: {
          trigger: el,
          scroller: resolveLandingScroller() ?? undefined,
          start,
          end,
          scrub,
          invalidateOnRefresh: true,
        },
      })

      dispose = () => {
        tween.scrollTrigger?.kill()
        tween.kill()
      }
    })()

    return () => {
      active = false
      dispose?.()
    }
  }, [drive, enabled, end, onUpdate, scrub, start])

  return { ref, drive }
}
