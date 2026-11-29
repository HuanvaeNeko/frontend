'use client'

import { useCallback, useEffect, useState } from 'react'
import type { JSAnimation } from 'animejs'
import { restoreStrokes, selectDrawableElements, snapshotStrokes, type StrokeState } from './drawableElements'

/** 动态 import('animejs') 拿到的模块形状；只用类型，编译后不会留下任何静态 import */
type AnimeModule = typeof import('animejs')

export interface DrawOnRevealOptions {
  /** 在容器内查找要描边的 SVG 几何元素，例如 SVG_GEOMETRY_SELECTOR */
  selector: string
  /**
   * IntersectionObserver 的 root。不传 → 容器所在的 `#top` 滚动容器（落地页是在 <main> 里滚，不是 window），
   * 找不到就退回视口；显式传 null → 直接用视口。
   */
  root?: HTMLElement | null
  /** IntersectionObserver rootMargin，默认 '0px'。想和 GSAP 的 `start: 'top 82%'` 对齐就传 '0px 0px -18% 0px' */
  rootMargin?: string
  /** 进入视口后等多久再开始画第一笔（让卡片的入场先走一段），默认 260ms */
  delay?: number
  /** 相邻两个元素之间错开多久，默认 70ms */
  stagger?: number
  /** 单个元素从 0 画到 1 的时长，默认 900ms */
  duration?: number
  /** 关掉后不预取、不观察、不动画，描边保持 SSR 的完整状态 */
  enabled?: boolean
}

export interface DrawOnReveal<T extends HTMLElement> {
  /** 挂到容器元素上；回调引用稳定，不会因为重渲染反复卸载重挂 */
  ref: (node: T | null) => void
}

const DEFAULT_DELAY = 260
const DEFAULT_STAGGER = 70
const DEFAULT_DURATION = 900
const DEFAULT_ROOT_MARGIN = '0px'

/** 描边动画专属的 ease：起笔加速、收笔减速，像手画的一样 */
const DRAW_EASE = 'inOutQuad'
/** draw = '起点 终点'（0~1）：'0 0' 完全隐藏，'0 1' 完整画出 */
const DRAW_HIDDEN = '0 0'
const DRAW_FULL = '0 1'

/** 滚动容器 id（LandingPage 的 <main id="top">）；只在 root 不传时用来找 IntersectionObserver 的 root */
const SCROLLER_SELECTOR = '#top'

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 水合后等浏览器空闲再做事；Safari / 旧版浏览器没有 requestIdleCallback，退回定时器。返回取消函数 */
function whenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(callback, { timeout: 2000 })
    // 有的 rIC 补丁只补了 request 没补 cancel，这里多判一层，清理时别抛错
    return () => {
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(id)
    }
  }
  const id = window.setTimeout(callback, 200)
  return () => window.clearTimeout(id)
}

/**
 * 容器进入视口时，用 anime.js 把里面匹配 `selector` 的 SVG 几何元素一笔一笔「画出来」。
 *
 * 定位是渐进增强，不是渲染的前提：
 * - SSR / 首帧描边完整可见，CSS 里绝不预先隐藏；只有动画真的要开始的那一刻才在同一 tick 里
 *   隐藏 + 起笔，不会出现「可见 → 消失 → 画出来」的闪烁；
 * - `prefers-reduced-motion: reduce` 或 `enabled === false` 时什么都不做（也不预取 anime.js）；
 * - anime.js 只通过动态 import 引入，并在浏览器空闲时预取，滚到那一屏时 chunk 通常已经在缓存里；
 *   chunk 加载失败也只是没有描边动画，图标照常显示；
 * - 只触发一次；卸载时断开观察、取消预取、停掉动画并把元素还原成动画前的样子。
 */
export function useDrawOnReveal<T extends HTMLElement>(options: DrawOnRevealOptions): DrawOnReveal<T> {
  const {
    selector,
    root: rootOption,
    rootMargin = DEFAULT_ROOT_MARGIN,
    delay = DEFAULT_DELAY,
    stagger = DEFAULT_STAGGER,
    duration = DEFAULT_DURATION,
    enabled = true,
  } = options

  // 容器用 callback ref 接出来再放进 effect 依赖：effect 不能依赖 ref.current
  const [container, setContainer] = useState<T | null>(null)
  const ref = useCallback((node: T | null) => setContainer(node), [])

  useEffect(() => {
    if (!container || !enabled || prefersReducedMotion()) return
    if (typeof IntersectionObserver === 'undefined') return

    const elements = selectDrawableElements(container, selector)
    // 没有可画的元素就别白拉一个 anime.js 回来
    if (elements.length === 0) return

    const root = rootOption !== undefined ? rootOption : container.closest<HTMLElement>(SCROLLER_SELECTOR)
    let disposed = false
    let started = false
    let anime: AnimeModule | null = null
    let animation: JSAnimation | null = null
    let strokes: StrokeState[] | null = null

    // 预取：只为把 chunk 提前放进模块缓存，不在这里碰 DOM
    const cancelIdle = whenIdle(() => {
      void import('animejs').then(
        (module) => {
          anime = module
        },
        // 离线 / 部署切换时旧 chunk 已下线：装饰缺席不影响功能，滚到时也不会再画
        () => {},
      )
    })

    const observer = new IntersectionObserver(
      (entries) => {
        // disconnect 之后浏览器不会再回调，这里再拦一道是保险：动画只允许起一次
        if (started || !entries.some((entry) => entry.isIntersecting)) return
        started = true
        observer.disconnect()
        void start()
      },
      { root, rootMargin },
    )
    observer.observe(container)

    async function start(): Promise<void> {
      if (disposed) return
      // 正常情况下空闲时已经预取过；用户滚得比预取还快时这里现拉，只是描边晚几十毫秒开始
      const module = anime ?? (await import('animejs').catch(() => null))
      if (!module || disposed) return

      // 必须在 createDrawable 之前记快照：它一创建就会写 pathLength 并把描边藏起来
      strokes = snapshotStrokes(elements)
      const drawables = module.svg.createDrawable(elements)
      // 先隐藏再起笔，中间没有任何 await，浏览器没机会画出「隐藏但未开始画」的一帧
      for (const drawable of drawables) drawable.setAttribute('draw', DRAW_HIDDEN)
      animation = module.animate(drawables, {
        draw: [DRAW_HIDDEN, DRAW_FULL],
        ease: DRAW_EASE,
        duration,
        delay: module.stagger(stagger, { start: delay }),
      })
    }

    return () => {
      disposed = true
      observer.disconnect()
      cancelIdle()
      animation?.cancel()
      if (strokes) restoreStrokes(strokes)
    }
  }, [container, enabled, selector, rootOption, rootMargin, delay, stagger, duration])

  return { ref }
}
