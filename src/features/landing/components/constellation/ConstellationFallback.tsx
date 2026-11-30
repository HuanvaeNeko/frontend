'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { useDrawOnReveal } from '../draw'
import { createConstellation, layoutAt, linksAt } from './constellation'

/** 与 constellationSketch 同一套配色：浅色 sky-700 链路 / slate-700 节点，深色 sky-400 / sky-300 */
const PALETTE = {
  light: { link: '#0369a1', node: '#334155' },
  dark: { link: '#38bdf8', node: '#7dd3fc' },
} as const

type Geometry = {
  width: number
  height: number
  nodes: Array<{ x: number; y: number; r: number; weight: number }>
  links: Array<{ x1: number; y1: number; x2: number; y2: number; alpha: number }>
}

/** progress = 1 的完成态，算一次就够：这是给跑不动 p5 的设备看的静帧 */
function buildGeometry(width: number, height: number): Geometry {
  const model = createConstellation({ width, height })
  layoutAt(model, 1, 0)
  linksAt(model, model.positions, 1)
  const pos = model.positions
  return {
    width,
    height,
    nodes: model.nodes.map((node, index) => ({
      x: pos[index * 2],
      y: pos[index * 2 + 1],
      r: node.radius,
      weight: node.weight,
    })),
    links: model.links
      .map((link, index) => ({
        x1: pos[link.a * 2],
        y1: pos[link.a * 2 + 1],
        x2: pos[link.b * 2],
        y2: pos[link.b * 2 + 1],
        alpha: model.linkAlpha[index],
      }))
      .filter((link) => link.alpha > 0.05),
  }
}

/**
 * 「对话星座」的 SVG 静帧：给不加载 p5 的设备（省流量 / 低内存 / 触屏窄屏）用。
 * 位置和链路来自同一个纯模型（constellation.ts），所以和 canvas 版是同一张图；
 * 只是画法换成 SVG 线稿 + anime.js 描边——链接在面板进入视口时一笔一笔连起来。
 */
export default function ConstellationFallback({ isDark, className }: { isDark: boolean; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const { ref: drawRef } = useDrawOnReveal<HTMLDivElement>({
    selector: '.constellation-link',
    delay: 200,
    stagger: 14,
    duration: 1200,
  })

  useLayoutEffect(() => {
    const host = hostRef.current
    if (!host) return
    const update = () => setSize({ width: host.clientWidth, height: host.clientHeight })
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  const geometry = useMemo(() => (size ? buildGeometry(size.width, size.height) : null), [size])
  const palette = isDark ? PALETTE.dark : PALETTE.light

  return (
    <div ref={hostRef} className={cn('pointer-events-none absolute inset-0', className)} aria-hidden="true">
      {geometry ? (
        <div ref={drawRef} className="h-full w-full">
          <svg className="h-full w-full" viewBox={`0 0 ${geometry.width} ${geometry.height}`} aria-hidden="true">
            {geometry.links.map((link, index) => (
              <line
                // 静帧，链路不会增减；下标做 key 在这里是稳定的
                // biome-ignore lint/suspicious/noArrayIndexKey: 链路是按模型顺序生成的静帧，顺序稳定
                key={index}
                className="constellation-link"
                x1={link.x1}
                y1={link.y1}
                x2={link.x2}
                y2={link.y2}
                stroke={palette.link}
                strokeOpacity={link.alpha}
                strokeWidth={1}
              />
            ))}
            {geometry.nodes.map((node, index) => (
              <circle
                // biome-ignore lint/suspicious/noArrayIndexKey: 节点是按模型顺序生成的静帧，顺序稳定
                key={index}
                cx={node.x}
                cy={node.y}
                r={node.r}
                fill={palette.node}
                fillOpacity={node.weight}
              />
            ))}
          </svg>
        </div>
      ) : null}
    </div>
  )
}
