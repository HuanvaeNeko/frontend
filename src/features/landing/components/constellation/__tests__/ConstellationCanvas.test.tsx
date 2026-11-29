import { act, cleanup, render } from '@testing-library/react'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConstellationCanvas, { type ConstellationCanvasProps } from '../ConstellationCanvas'
import { loadP5, type P5Constructor } from '../loadP5'

// p5 真身是 ~450 KB 的 chunk：这里只验证「什么时候去加载它、加载后怎么指挥 loop / redraw / remove」
vi.mock('../loadP5', () => ({ loadP5: vi.fn() }))

// ------------------------------------------------------------------ 假 p5

type Sketch = (p: FakeP5) => void

/** 记录每个实例上的生命周期调用；setup 在微任务里跑、跑完先画一帧，和 p5 2.x 的行为一致 */
class FakeP5 {
  static instances: FakeP5[] = []
  /** false → 构造后不自动 setup，由测试调用 releasePending() 决定时机 */
  static autoSetup = true
  private static pending: (() => void)[] = []
  static releasePending() {
    for (const fn of FakeP5.pending.splice(0)) fn()
  }
  readonly calls: string[] = []
  frames = 0
  looping = false
  removed = false
  setup?: () => void
  draw?: () => void
  readonly LINES = 'lines'
  readonly drawingContext = {
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: () => {},
    fillRect: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
  }
  private readonly node: HTMLElement

  constructor(sketch: Sketch, node: HTMLElement) {
    this.node = node
    FakeP5.instances.push(this)
    const start = () => {
      if (this.removed) return
      this.calls.push('setup')
      sketch(this)
      this.setup?.()
      this._setupDone = true
      // p5 2.x：setup 之后必定先画一帧，再根据 _loop 决定要不要继续
      this.draw?.()
    }
    if (FakeP5.autoSetup) queueMicrotask(start)
    else FakeP5.pending.push(start)
  }
  private _setupDone = false

  createCanvas(w: number, h: number) {
    this.calls.push(`createCanvas:${w}x${h}`)
    const canvas = document.createElement('canvas')
    this.node.appendChild(canvas)
    return { elt: canvas }
  }
  resizeCanvas(w: number, h: number) {
    this.calls.push(`resizeCanvas:${w}x${h}`)
  }
  pixelDensity(d: number) {
    this.calls.push(`pixelDensity:${d}`)
  }
  loop() {
    this.looping = true
    this.calls.push('loop')
  }
  noLoop() {
    this.looping = false
    this.calls.push('noLoop')
  }
  isLooping() {
    return this.looping
  }
  redraw() {
    this.calls.push('redraw')
    // 和真 p5 一样：setup 没跑完时 redraw 是空操作
    if (this._setupDone) this.draw?.()
  }
  remove() {
    this.removed = true
    this.looping = false
    this.calls.push('remove')
    this.node.querySelector('canvas')?.remove()
  }
  clear() {
    this.frames++
  }
  // 其余绘制 API 在这里没有意义
  stroke() {}
  strokeWeight() {}
  beginShape() {}
  endShape() {}
  vertex() {}
  noStroke() {}
  noFill() {}
  fill() {}
  circle() {}
}
const FakeP5Ctor = FakeP5 as unknown as P5Constructor

// ------------------------------------------------------------------ 假观察者

let intersectionCallbacks: ((entries: { isIntersecting: boolean }[]) => void)[]
let resizeCallbacks: ((entries: { contentRect: { width: number; height: number } }[]) => void)[]
let disconnected: string[]

class FakeIntersectionObserver {
  constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
    intersectionCallbacks.push(cb)
  }
  observe() {}
  disconnect() {
    disconnected.push('io')
  }
}
class FakeResizeObserver {
  constructor(cb: (entries: { contentRect: { width: number; height: number } }[]) => void) {
    resizeCallbacks.push(cb)
  }
  observe() {}
  disconnect() {
    disconnected.push('ro')
  }
}

const originals = new Map<string, PropertyDescriptor | undefined>()
function stubWindow(name: string, value: unknown) {
  if (!originals.has(name)) originals.set(name, Object.getOwnPropertyDescriptor(window, name))
  Object.defineProperty(window, name, { value, configurable: true, writable: true })
}

function setIntersecting(isIntersecting: boolean) {
  const cb = intersectionCallbacks[intersectionCallbacks.length - 1]
  if (!cb) throw new Error('没有 IntersectionObserver')
  act(() => cb([{ isIntersecting }]))
}

function resize(width: number, height: number) {
  const cb = resizeCallbacks[resizeCallbacks.length - 1]
  if (!cb) throw new Error('没有 ResizeObserver')
  act(() => cb([{ contentRect: { width, height } }]))
}

/** 让 loadP5 的 promise 链、p5 的微任务 setup、首帧都在 act 里跑完 */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function latest(): FakeP5 | undefined {
  return FakeP5.instances[FakeP5.instances.length - 1]
}

/** 最近一个 p5 实例；没有就是测试写错了 */
function instance(): FakeP5 {
  const p = latest()
  if (!p) throw new Error('没有 p5 实例')
  return p
}

function renderCanvas(props: Partial<ConstellationCanvasProps> = {}) {
  const drive = { progress: 0 }
  const utils = {
    drive,
    onReady: vi.fn(),
  }
  const view = render(
    <ConstellationCanvas drive={drive} isDark={false} enableMotion onReady={utils.onReady} {...props} />,
  )
  return { ...utils, ...view }
}

beforeEach(() => {
  FakeP5.instances = []
  FakeP5.autoSetup = true
  FakeP5.releasePending()
  intersectionCallbacks = []
  resizeCallbacks = []
  disconnected = []
  vi.mocked(loadP5).mockReset()
  vi.mocked(loadP5).mockResolvedValue(FakeP5Ctor)
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  stubWindow('matchMedia', (query: string) => ({ matches: media[query] ?? false, media: query }))
  stubWindow('innerWidth', 1440)
  // happy-dom 没有布局：统一给个面板尺寸，否则 0×0 什么都画不出来
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { get: () => 300, configurable: true })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { get: () => 200, configurable: true })
})
let media: Record<string, boolean>

afterAll(() => {
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(window, name, descriptor)
    else Reflect.deleteProperty(window, name)
  }
  originals.clear()
  vi.unstubAllGlobals()
})

afterEach(cleanup)

describe('ConstellationCanvas —— 懒加载与循环控制', () => {
  it('受限设备（粗指针 + 窄屏）永远不加载 p5', async () => {
    media = { '(pointer: coarse)': true }
    stubWindow('innerWidth', 390)
    const { container, onReady } = renderCanvas()
    await flush()
    expect(loadP5).not.toHaveBeenCalled()
    expect(container.querySelector('canvas')).toBeNull()
    expect(onReady).not.toHaveBeenCalled()
    // 根节点是 absolute inset-0 + aria-hidden 的装饰容器
    const host = container.firstElementChild
    expect(host?.getAttribute('aria-hidden')).toBe('true')
    expect(host?.className).toContain('absolute')
    expect(host?.className).toContain('inset-0')
  })

  it('离视口时不加载；进入 200px 范围后才 import 并开始循环', async () => {
    renderCanvas()
    await flush()
    expect(loadP5).not.toHaveBeenCalled()
    setIntersecting(true)
    await flush()
    expect(loadP5).toHaveBeenCalledTimes(1)
    const p = latest()
    expect(p).toBeDefined()
    expect(p?.calls).toContain('createCanvas:300x200')
    expect(p?.calls).toContain('pixelDensity:1')
    expect(p?.calls).toContain('loop')
    expect(p?.isLooping()).toBe(true)
  })

  it('滚出视口 → noLoop；滚回来 → loop', async () => {
    renderCanvas()
    setIntersecting(true)
    await flush()
    const p = latest()
    expect(p?.isLooping()).toBe(true)
    act(() => setIntersecting(false))
    expect(p?.calls.at(-1)).toBe('noLoop')
    expect(p?.isLooping()).toBe(false)
    act(() => setIntersecting(true))
    expect(p?.calls.at(-1)).toBe('loop')
    expect(p?.isLooping()).toBe(true)
  })

  it('enableMotion=false → 只画一帧静态图，不 loop；progress 变了经 scroll 事件重画', async () => {
    const drive = { progress: 0 }
    const onReady = vi.fn()
    render(<ConstellationCanvas drive={drive} isDark={false} enableMotion={false} onReady={onReady} />)
    setIntersecting(true)
    await flush()
    const p = latest()
    expect(p).toBeDefined()
    expect(p?.calls).not.toContain('loop')
    expect(p?.isLooping()).toBe(false)
    expect(onReady).toHaveBeenCalledTimes(1)
    const frames = p?.frames ?? 0
    expect(frames).toBe(1)

    // GSAP scrub 在 scroll 事件里改了 progress → 组件用 rAF 轮询到变化后重画一帧
    drive.progress = 0.7
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    await flush()
    expect(p?.frames).toBe(frames + 1)
    expect(p?.isLooping()).toBe(false)

    // progress 没变就不重画
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    await flush()
    expect(p?.frames).toBe(frames + 1)
  })

  it('enableMotion 从 true 切到 false → noLoop，再切回 → loop', async () => {
    const { rerender } = renderCanvas()
    setIntersecting(true)
    await flush()
    const p = latest()
    expect(p?.isLooping()).toBe(true)
    rerender(<ConstellationCanvas drive={{ progress: 0.2 }} isDark={false} enableMotion={false} />)
    expect(p?.isLooping()).toBe(false)
    rerender(<ConstellationCanvas drive={{ progress: 0.2 }} isDark={false} enableMotion />)
    expect(p?.isLooping()).toBe(true)
  })

  it('主题切换不重新加载 p5（theme 只换色板）', async () => {
    const { rerender } = renderCanvas()
    setIntersecting(true)
    await flush()
    rerender(<ConstellationCanvas drive={{ progress: 0.2 }} isDark enableMotion />)
    rerender(<ConstellationCanvas drive={{ progress: 0.2 }} isDark={false} enableMotion />)
    expect(loadP5).toHaveBeenCalledTimes(1)
    expect(FakeP5.instances).toHaveLength(1)
  })

  it('onReady 在首帧之后只调一次', async () => {
    const { onReady } = renderCanvas()
    setIntersecting(true)
    await flush()
    expect(onReady).toHaveBeenCalledTimes(1)
    const p = instance()
    act(() => p.redraw())
    act(() => p.redraw())
    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('ResizeObserver 回调 → resizeCanvas + 重建模型 + 重画', async () => {
    renderCanvas()
    setIntersecting(true)
    await flush()
    const p = latest()
    // 首次尺寸来自 host.clientWidth/Height，不走 resizeCanvas
    expect(p?.calls).not.toContain('resizeCanvas:300x200')
    resize(400, 250)
    expect(p?.calls).toContain('resizeCanvas:400x250')
  })

  it('卸载 → remove()、观察者 disconnect、监听全部移除', async () => {
    const add = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderCanvas()
    setIntersecting(true)
    await flush()
    const p = latest()
    expect(p).toBeDefined()
    add.mockClear()
    unmount()
    expect(p?.calls).toContain('remove')
    expect(p?.removed).toBe(true)
    expect(disconnected).toEqual(expect.arrayContaining(['io', 'ro']))
    // window 上监听过的每个类型都要被移除
    const added = new Set<string>()
    for (const call of add.mock.calls) added.add(call[0])
    const removed = new Set<string>()
    for (const call of removeSpy.mock.calls) removed.add(call[0])
    for (const type of added) expect(removed.has(type)).toBe(true)
    add.mockRestore()
    removeSpy.mockRestore()
  })

  it('p5 实例已建、setup 还没跑就卸载 → 不建画布，稍后仍然 remove', async () => {
    FakeP5.autoSetup = false
    const { unmount } = renderCanvas()
    setIntersecting(true)
    await flush()
    const p = latest()
    expect(p).toBeDefined()
    expect(p?.removed).toBe(false)
    unmount()
    FakeP5.releasePending()
    await flush()
    expect(p?.calls).not.toContain('createCanvas:300x200')
    expect(p?.removed).toBe(true)
    expect(p?.calls).toContain('remove')
  })

  it('p5 加载失败 → 不抛错、不画任何东西、onReady 不调', async () => {
    vi.mocked(loadP5).mockRejectedValueOnce(new Error('chunk load failed'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container, onReady } = renderCanvas()
    setIntersecting(true)
    await expect(flush()).resolves.toBeUndefined()
    expect(container.querySelector('canvas')).toBeNull()
    expect(onReady).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    warn.mockRestore()
    error.mockRestore()
  })

  it('draw 抛错 → 记一次日志并 noLoop，不向外抛', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderCanvas()
    setIntersecting(true)
    await flush()
    const p = instance()
    p.clear = () => {
      throw new Error('boom')
    }
    act(() => p.redraw())
    expect(p.calls.at(-1)).toBe('noLoop')
    expect(error).toHaveBeenCalledTimes(1)
    act(() => p.redraw())
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })

  it('drive.progress 每帧被外部改写不会触发 React 重渲染', async () => {
    let renders = 0
    const drive = { progress: 0 }
    function Probe() {
      renders++
      return <ConstellationCanvas drive={drive} isDark={false} enableMotion />
    }
    const view = render(<Probe />)
    setIntersecting(true)
    await flush()
    const before = renders
    drive.progress = 0.5
    await flush()
    act(() => instance().redraw())
    expect(renders).toBe(before)
    view.unmount()
  })
})
