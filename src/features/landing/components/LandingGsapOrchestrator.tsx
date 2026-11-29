'use client'

import { useEffect } from 'react'

export default function LandingGsapOrchestrator() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let active = true
    const cleanups: Array<() => void> = []

    void (async () => {
      const gsapModule = await import('gsap')
      const scrollTriggerModule = await import('gsap/ScrollTrigger')
      if (!active) return

      const gsap = gsapModule.default
      const ScrollTrigger = scrollTriggerModule.ScrollTrigger
      gsap.registerPlugin(ScrollTrigger)

      const ctx = gsap.context(() => {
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

        gsap.utils.toArray<HTMLElement>('[data-gsap="grid-card"]').forEach((card) => {
          const glow = card.querySelector('[data-gsap="grid-card-glow"]') as HTMLElement | null
          const onMove = (event: MouseEvent) => {
            const rect = card.getBoundingClientRect()
            const x = ((event.clientX - rect.left) / rect.width - 0.5) * 14
            const y = ((event.clientY - rect.top) / rect.height - 0.5) * 12
            gsap.to(card, { rotateY: x, rotateX: -y, transformPerspective: 900, duration: 0.35, ease: 'power2.out' })
            if (glow) {
              gsap.to(glow, {
                x: event.clientX - rect.left - rect.width / 2,
                y: event.clientY - rect.top - rect.height / 2,
                duration: 0.3,
                ease: 'power2.out',
              })
            }
          }
          const onLeave = () => {
            gsap.to(card, { rotateY: 0, rotateX: 0, duration: 0.45, ease: 'power3.out' })
            if (glow) gsap.to(glow, { x: 0, y: 0, duration: 0.45, ease: 'power3.out' })
          }
          card.addEventListener('mousemove', onMove)
          card.addEventListener('mouseleave', onLeave)
          cleanups.push(() => {
            card.removeEventListener('mousemove', onMove)
            card.removeEventListener('mouseleave', onLeave)
          })
        })

        gsap.utils.toArray<HTMLElement>('[data-magnetic]').forEach((button) => {
          const onMove = (event: MouseEvent) => {
            const rect = button.getBoundingClientRect()
            const x = (event.clientX - rect.left - rect.width / 2) * 0.16
            const y = (event.clientY - rect.top - rect.height / 2) * 0.16
            gsap.to(button, { x, y, duration: 0.25, ease: 'power2.out', overwrite: false })
          }
          const onLeave = () => {
            gsap.to(button, { x: 0, y: 0, duration: 0.35, ease: 'power3.out', overwrite: false })
          }
          button.addEventListener('mousemove', onMove)
          button.addEventListener('mouseleave', onLeave)
          cleanups.push(() => {
            button.removeEventListener('mousemove', onMove)
            button.removeEventListener('mouseleave', onLeave)
          })
        })

        ScrollTrigger.refresh()
      })

      cleanups.push(() => {
        ctx.revert()
        ScrollTrigger.defaults({}) 
        ScrollTrigger.getAll().forEach((t) => t.kill())
      })
    })()

    return () => {
      active = false
      cleanups.forEach((fn) => fn())
      document.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
        el.style.removeProperty('opacity')
        el.style.removeProperty('visibility')
        el.style.removeProperty('transform')
      })
    }
  }, [])

  return null
}
