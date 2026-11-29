'use client'

import { useEffect } from 'react'

/**
 * 落地页的滚动编排，全部交给 GSAP + ScrollTrigger（scrub、按滚动位置触发的 reveal）。
 * 落地页上三个动画库的分工见 docs/ANIMATION.md：
 * - 首帧入场：globals.css 里的 @keyframes（不等 JS）；
 * - React 组件层的布局 / 手势动画：Motion（LandingControls、HeroActions）；
 * - SVG 线稿绘制：anime.js（FeaturesSection 的图标）；
 * - 与滚动进度挂钩的图形：这里只产出进度（见 useScrollDrive），画什么由消费方决定。
 */
export default function LandingGsapOrchestrator() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let active = true
    let cleanup: (() => void) | null = null

    void (async () => {
      const gsapModule = await import('gsap')
      const scrollTriggerModule = await import('gsap/ScrollTrigger')
      if (!active) return

      const gsap = gsapModule.default
      const ScrollTrigger = scrollTriggerModule.ScrollTrigger
      gsap.registerPlugin(ScrollTrigger)

      const ctx = gsap.context(() => {
        // 落地页滚动发生在 <main id="top"> 里，不是 window，ScrollTrigger 要显式指定 scroller
        const scroller = document.querySelector('#top') as HTMLElement | null
        if (scroller) {
          ScrollTrigger.defaults({ scroller })
        }

        // hero 的入场动画已经搬到 globals.css 的 @keyframes（首帧就开始、不等 JS）。
        // 这里只保留依赖滚动的效果；不要再对 [data-gsap="hero-*"] 做 from(autoAlpha: 0)，
        // 那会把 SSR 已经画出来的内容先拉回不可见再淡入（生产实测的「可见 → 消失 → 淡入」闪烁）。
        gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el, index) => {
          gsap.fromTo(
            el,
            { y: 36, autoAlpha: 0, rotateX: 8 },
            {
              y: 0,
              autoAlpha: 1,
              rotateX: 0,
              duration: 0.8,
              delay: Math.min(index * 0.04, 0.22),
              ease: 'power3.out',
              scrollTrigger: {
                trigger: el,
                start: 'top 82%',
                once: true,
                invalidateOnRefresh: true,
              },
            }
          )
        })

        gsap.utils.toArray<HTMLElement>('[data-parallax]').forEach((el) => {
          gsap.to(el, {
            yPercent: -18,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
              scrub: 1.2,
              start: 'top bottom',
              end: 'bottom top',
            },
          })
        })

        ScrollTrigger.refresh()
      })

      cleanup = () => {
        ctx.revert()
        ScrollTrigger.defaults({})
        ScrollTrigger.getAll().forEach((trigger) => trigger.kill())
      }
    })()

    return () => {
      active = false
      cleanup?.()
      document.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
        el.style.removeProperty('opacity')
        el.style.removeProperty('visibility')
        el.style.removeProperty('transform')
      })
    }
  }, [])

  return null
}
