/**
 * p5 实例模式的「对话星座」运行时：负责画布生命周期、循环开关、尺寸 / 指针监听和逐帧绘制。
 * React 外壳（ConstellationCanvas）只做两件事：决定何时动态 import p5、把可见性 / 主题 /
 * 动效开关的变化转发给这里。所有状态都是命令式的，progress 每帧从外部读取，不经过 React。
 */
import type p5 from 'p5'
import {
  createConstellation,
  layoutAt,
  linksAt,
  pulsesAt,
  PULSE_STRIDE,
  type ConstellationModel,
  type ConstellationPointer,
} from './constellation'
import type { P5Constructor } from './loadP5'

export interface ConstellationSketchOptions {
  /** 每帧读取，0..1 */
  getProgress: () => number
  isDark: () => boolean
  isMotionEnabled: () => boolean
  /** 第一帧画完（已可见）后调一次 */
  onFirstFrame: () => void
}

export interface ConstellationSketchHandle {
  /** 在视口内 && 标签页可见；否则停掉循环 */
  setVisible(visible: boolean): void
  setTheme(dark: boolean): void
  setMotion(_enabled: boolean): void
  dispose(): void
}

type Rgb = readonly [number, number, number]
interface Palette {
  link: Rgb
  node: Rgb
  pulse: Rgb
}

// 浅色：sky-700 链路 / slate-700 节点 / sky-500 脉冲；深色：sky-400 / sky-300 / sky-200。
// 链路在浅底上要比 sky-500 深一档才看得见（sky-500 会淡成背景），脉冲反而更亮才能从链路上跳出来。
// 都是低 alpha 叠在面板上，文字始终在最上层。
const PALETTES: Record<'light' | 'dark', Palette> = {
  light: { link: [3, 105, 161], node: [51, 65, 85], pulse: [14, 165, 233] },
  dark: { link: [56, 189, 248], node: [125, 211, 252], pulse: [186, 230, 253] },
}

/** 高分屏上限 1.5：再往上肉眼几乎看不出，填充率却平方增长 */
const MAX_DPR = 1.5
/** 链路按 alpha 分 16 档批量画：p5 2.x 每个 line() 都要建 Shape + Path2D，逐条画太浪费 */
const ALPHA_BUCKETS = 16
/** 静态模式下 progress 变化超过这个量才重画 */
const PROGRESS_EPSILON = 0.002

export function mountConstellation(
  P5: P5Constructor,
  host: HTMLElement,
  options: ConstellationSketchOptions,
): ConstellationSketchHandle {
  let disposed = false
  let setupRan = false
  let visible = true
  let firstFrameDone = false
  let errored = false
  /** 静态模式下是否有东西变了需要重画 */
  let dirty = true
  let width = Math.max(0, Math.floor(host.clientWidth))
  let height = Math.max(0, Math.floor(host.clientHeight))
  let model: ConstellationModel | null = null
  let buckets: Int32Array | null = null
  const bucketCounts = new Int32Array(ALPHA_BUCKETS)
  let palette: Palette = options.isDark() ? PALETTES.dark : PALETTES.light
  let gradient: CanvasGradient | null = null
  let canvasEl: HTMLCanvasElement | null = null
  let lastDrawnProgress = Number.NaN
  let progressCheck = 0

  const pointer = { x: 0, y: 0, tx: 0, ty: 0, strength: 0, target: 0 }
  const pointerArg: ConstellationPointer = { x: 0, y: 0, strength: 0 }

  function rebuildModel() {
    if (width < 1 || height < 1) {
      model = null
      return
    }
    model = createConstellation({ width, height })
    buckets = new Int32Array(model.links.length * ALPHA_BUCKETS)
    gradient = null
    dirty = true
  }

  function applyLoopState(force = false) {
    if (!setupRan || disposed) return
    const wantLoop = visible && !document.hidden && options.isMotionEnabled()
    if (wantLoop) {
      if (!inst.isLooping()) inst.loop()
      return
    }
    if (inst.isLooping()) inst.noLoop()
    if (force || dirty) {
      dirty = false
      void inst.redraw()
    }
  }

  function drawFrame(p: p5) {
    if (!model) return
    const progress = clamp01(options.getProgress())
    lastDrawnProgress = progress
    // 不用 p.millis()：它在 p5/utilities 子包里，为它多打一个 chunk 不值；performance.now() 一样单调
    const time = performance.now() / 1000

    // 指针位置 / 强度都做指数平滑，进入离开不会跳变
    pointer.strength += (pointer.target - pointer.strength) * 0.08
    pointer.x += (pointer.tx - pointer.x) * 0.15
    pointer.y += (pointer.ty - pointer.y) * 0.15
    const usePointer = pointer.strength > 0.01
    if (usePointer) {
      pointerArg.x = pointer.x
      pointerArg.y = pointer.y
      pointerArg.strength = pointer.strength
    }
    const positions = layoutAt(model, progress, time, usePointer ? pointerArg : undefined)
    linksAt(model, positions, progress)
    const pulseCount = pulsesAt(model, positions, progress, time)

    p.clear()
    drawLinks(p, positions)
    drawNodes(p, positions)
    drawPulses(p, pulseCount)
    punchCentre(p)
  }

  function drawLinks(p: p5, positions: Float32Array) {
    if (!model || !buckets) return
    const { links, linkAlpha } = model
    bucketCounts.fill(0)
    for (let i = 0; i < links.length; i++) {
      const alpha = linkAlpha[i]
      if (alpha < 0.02) continue
      const k = Math.min(ALPHA_BUCKETS - 1, (alpha * ALPHA_BUCKETS) | 0)
      buckets[k * links.length + bucketCounts[k]++] = i
    }
    const [r, g, b] = palette.link
    p.strokeWeight(1)
    for (let k = 0; k < ALPHA_BUCKETS; k++) {
      const n = bucketCounts[k]
      if (n === 0) continue
      p.stroke(r, g, b, Math.round(((k + 0.5) / ALPHA_BUCKETS) * 255))
      p.beginShape(p.LINES)
      const base = k * links.length
      for (let j = 0; j < n; j++) {
        const link = links[buckets[base + j]]
        p.vertex(positions[link.a * 2], positions[link.a * 2 + 1])
        p.vertex(positions[link.b * 2], positions[link.b * 2 + 1])
      }
      p.endShape()
    }
  }

  function drawNodes(p: p5, positions: Float32Array) {
    if (!model) return
    const { nodes, settled } = model
    const [r, g, b] = palette.node
    p.noStroke()
    // 先画所有光晕再画所有核心，免得后画的光晕盖住先画的核心。
    // 核心直径 2.6–6px（spec：2–4px 核心加一点归位后的长大），光晕直径约核心的 2.5 倍、alpha 很低：
    // 再大一圈就会变成一颗颗灰泡泡，压过文字
    for (const node of nodes) {
      const i = node.index
      const e = settled[i]
      const glow = (0.07 + 0.04 * e) * node.weight
      if (glow < 0.01) continue
      p.fill(r, g, b, Math.round(glow * 255))
      p.circle(positions[i * 2], positions[i * 2 + 1], node.radius * (4.5 + 1.5 * e))
    }
    for (const node of nodes) {
      const i = node.index
      const e = settled[i]
      // 散落阶段（e = 0）也要看得见是「一片噪点」，所以起点就给 0.5，归位后再提一点
      const alpha = (0.5 + 0.4 * e) * node.weight
      p.fill(r, g, b, Math.round(alpha * 255))
      p.circle(positions[i * 2], positions[i * 2 + 1], node.radius * 2 * (0.9 + 0.3 * e))
    }
  }

  function drawPulses(p: p5, count: number) {
    if (!model || count === 0) return
    const data = model.pulseData
    const [r, g, b] = palette.pulse
    for (let k = 0; k < count; k++) {
      const o = k * PULSE_STRIDE
      const x = data[o]
      const y = data[o + 1]
      const alpha = data[o + 2]
      const ringAlpha = data[o + 5]
      p.noStroke()
      p.fill(r, g, b, Math.round(alpha * 0.25 * 255))
      p.circle(x, y, 10)
      p.fill(r, g, b, Math.round((0.5 + 0.5 * alpha) * 255))
      p.circle(x, y, 3.2)
      if (ringAlpha > 0.01) {
        p.noFill()
        p.stroke(r, g, b, Math.round(ringAlpha * 255))
        p.strokeWeight(1)
        p.circle(data[o + 3], data[o + 4], data[o + 6] * 2)
      }
    }
  }

  /**
   * 中央留白：用 destination-out 在椭圆里按径向渐变「擦淡」已画好的内容，
   * 文字后面永远比四周淡。save/restore 包住，p5 缓存的 fillStyle 不会被污染。
   */
  function punchCentre(p: p5) {
    const ctx = p.drawingContext
    if (!ctx || !('createRadialGradient' in ctx) || !model) return
    const w = model.width
    const h = model.height
    const rx = w * 0.33
    const ry = h * 0.35
    if (!gradient) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
      g.addColorStop(0, 'rgba(0,0,0,0.6)')
      g.addColorStop(0.5, 'rgba(0,0,0,0.45)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      gradient = g
    }
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.translate(w / 2, h / 2)
    ctx.scale(1, ry / rx)
    ctx.fillStyle = gradient
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2)
    ctx.restore()
  }

  const sketch = (p: p5) => {
    p.setup = () => {
      // 还没 setup 就被卸载：什么都别建，dispose 里的 setTimeout 会负责 remove
      if (disposed) return
      setupRan = true
      const renderer = p.createCanvas(Math.max(1, width), Math.max(1, height))
      canvasEl = renderer.elt
      canvasEl.style.display = 'block'
      p.pixelDensity(Math.min(window.devicePixelRatio || 1, MAX_DPR))
      rebuildModel()
      // 不在这里 redraw：p5 在 setup 之后必定先画一帧，静态模式靠那一帧就够了
      dirty = false
      applyLoopState()
    }
    p.draw = () => {
      if (disposed || !model) return
      try {
        drawFrame(p)
        dirty = false
      } catch (error) {
        // p5 2.x 的 draw 外面是 async 包装，异常会变成 unhandled rejection 而且每帧重复一次：
        // 记一次日志然后停掉循环，面板退化为纯 CSS 渐变
        if (!errored) {
          errored = true
          console.error('[constellation] draw 出错，已停止动画', error)
        }
        p.noLoop()
      }
      if (!firstFrameDone) {
        firstFrameDone = true
        options.onFirstFrame()
      }
    }
  }

  const inst = new P5(sketch, host)

  const ro = new ResizeObserver((entries) => {
    const rect = entries[entries.length - 1]?.contentRect
    if (!rect || disposed) return
    const w = Math.round(rect.width)
    const h = Math.round(rect.height)
    if (w === width && h === height) return
    width = w
    height = h
    if (w < 1 || h < 1 || !setupRan) return
    // noRedraw = true：画不画由 applyLoopState 统一决定（静态模式只画一次）
    inst.resizeCanvas(w, h, true)
    rebuildModel()
    applyLoopState(true)
  })
  ro.observe(host)

  // 画布在文字下面、不是命中目标，所以监听 window 再换算到画布坐标
  const onPointerMove = (event: PointerEvent) => {
    const canvas = canvasEl
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    pointer.tx = event.clientX - rect.left
    pointer.ty = event.clientY - rect.top
    pointer.target = 1
  }
  const onPointerLeave = () => {
    pointer.target = 0
  }
  const onPointerOut = (event: PointerEvent) => {
    if (!event.relatedTarget) pointer.target = 0
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerleave', onPointerLeave)
  window.addEventListener('pointercancel', onPointerLeave)
  window.addEventListener('pointerout', onPointerOut)

  // 静态模式（enableMotion = false）没有逐帧读取，靠 scroll / resize 事件轻量轮询 progress；
  // 用 rAF 推迟一拍，保证读到的是 GSAP ScrollTrigger 在本次事件里刚写的新值
  const onMaybeProgressChange = () => {
    if (disposed || !setupRan || inst.isLooping() || progressCheck) return
    progressCheck = requestAnimationFrame(() => {
      progressCheck = 0
      if (disposed || !setupRan || inst.isLooping()) return
      const progress = clamp01(options.getProgress())
      if (Math.abs(progress - lastDrawnProgress) < PROGRESS_EPSILON) return
      dirty = true
      if (visible) applyLoopState()
    })
  }
  // capture：scroll 不冒泡，这样 #top 和任何内层滚动容器的事件都能收到
  window.addEventListener('scroll', onMaybeProgressChange, { passive: true, capture: true })
  window.addEventListener('resize', onMaybeProgressChange, { passive: true })

  const onVisibilityChange = () => applyLoopState()
  document.addEventListener('visibilitychange', onVisibilityChange)

  return {
    setVisible(next) {
      if (disposed || visible === next) return
      visible = next
      applyLoopState()
    },
    setTheme(dark) {
      const next = dark ? PALETTES.dark : PALETTES.light
      if (next === palette) return
      palette = next
      dirty = true
      applyLoopState()
    },
    setMotion() {
      applyLoopState(true)
    },
    dispose() {
      if (disposed) return
      disposed = true
      ro.disconnect()
      if (progressCheck) cancelAnimationFrame(progressCheck)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerleave', onPointerLeave)
      window.removeEventListener('pointercancel', onPointerLeave)
      window.removeEventListener('pointerout', onPointerOut)
      window.removeEventListener('scroll', onMaybeProgressChange, { capture: true })
      window.removeEventListener('resize', onMaybeProgressChange)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (setupRan) {
        void inst.remove()
      } else {
        // setup 是在微任务里跑的，现在 remove() 是空操作：等一轮宏任务让 p5 把 setup 跑完再 remove，
        // 否则它创建的默认画布和 window 监听会残留
        setTimeout(() => void inst.remove(), 0)
      }
    },
  }
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}
