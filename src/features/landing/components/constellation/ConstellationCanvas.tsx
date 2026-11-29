'use client'

import { useEffect, useRef } from 'react'
import { backdropBlockedByDevice } from '@/lib/deviceCapability'
import { cn } from '@/lib/utils'
import { loadP5 } from './loadP5'
import type { ConstellationDrive } from './constellation'
import type { ConstellationSketchHandle } from './constellationSketch'
import { mountConstellation } from './constellationSketch'

export type { ConstellationDrive }

export type ConstellationCanvasProps = {
  /** 0..1，由外层 GSAP ScrollTrigger scrub 写入；每帧读，不会触发 React 渲染 */
  drive: ConstellationDrive
  isDark: boolean
  /** false → 不跑动画循环：只在 progress / 尺寸 / 主题变化时重画一帧 */
  enableMotion: boolean
  className?: string
  /** 第一帧可见后调一次，父组件用它把画布淡入 */
  onReady?: () => void
}

/**
 * 下载面板背后的「对话星座」：progress 0 → 散落噪点，1 → 节点成簇、链路相连、脉冲流动。
 * 纯装饰（aria-hidden），文字和按钮永远在它上面。
 *
 * p5 只在「离视口 200px 以内 && 非受限设备」时才动态加载；加载失败就什么都不画，
 * 面板退化为父组件的 CSS 渐变，绝不抛错。
 */
export default function ConstellationCanvas({ drive, isDark, enableMotion, className, onReady }: ConstellationCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const handleRef = useRef<ConstellationSketchHandle | null>(null)
  // 最新的 props 存在 ref 里给运行时按需读取：progress 由外部逐帧改写，不能走 setState / 重渲染
  const latest = useRef({ drive, isDark, enableMotion, onReady })
  useEffect(() => {
    latest.current = { drive, isDark, enableMotion, onReady }
  })

  useEffect(() => {
    const host = hostRef.current
    if (!host || backdropBlockedByDevice()) return

    let disposed = false
    let loading = false
    let loaded = false
    let inView = false
    const isVisible = () => inView && !document.hidden

    const ensureLoaded = () => {
      if (loading || loaded || disposed) return
      loading = true
      loadP5()
        .then((P5) => {
          if (disposed) return
          loaded = true
          const handle = mountConstellation(P5, host, {
            getProgress: () => clamp01(latest.current.drive.progress),
            isDark: () => latest.current.isDark,
            isMotionEnabled: () => latest.current.enableMotion,
            onFirstFrame: () => {
              if (!disposed) latest.current.onReady?.()
            },
          })
          handleRef.current = handle
          handle.setVisible(isVisible())
        })
        .catch((error: unknown) => {
          // 弱网 / 旧浏览器拿不到 p5：什么都不画，父组件的渐变照常显示
          loading = false
          if (import.meta.env.DEV) console.warn('[constellation] p5 加载失败', error)
        })
    }

    // 页面在 #top 里滚动，root 得指向它而不是 viewport；rootMargin 提前 200px 开始加载
    const scroller = document.querySelector<HTMLElement>('#top')
    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(
            (entries) => {
              const entry = entries[entries.length - 1]
              if (!entry) return
              inView = entry.isIntersecting
              if (inView) ensureLoaded()
              handleRef.current?.setVisible(isVisible())
            },
            { root: scroller ?? null, rootMargin: '200px' },
          )
    if (io) io.observe(host)
    else inView = true
    if (inView) ensureLoaded()

    const onVisibilityChange = () => handleRef.current?.setVisible(isVisible())
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      disposed = true
      io?.disconnect()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      handleRef.current?.dispose()
      handleRef.current = null
    }
  }, [])

  // 主题 / 动效开关变了要主动通知运行时（它自己只在决定循环状态时读 getter）
  useEffect(() => {
    handleRef.current?.setTheme(isDark)
  }, [isDark])
  useEffect(() => {
    handleRef.current?.setMotion(enableMotion)
  }, [enableMotion])

  return <div ref={hostRef} className={cn('pointer-events-none absolute inset-0', className)} aria-hidden="true" />
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}
