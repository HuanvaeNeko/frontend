import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDrawOnReveal, type DrawOnRevealOptions } from '../useDrawOnReveal'
import {
  FakeIntersectionObserver,
  flush,
  installFakeIntersectionObserver,
  restoreWindow,
  stubIdleCallback,
  stubReducedMotion,
  stubWindow,
  type IdleHandle,
} from './testUtils'

/** animejs 的替身：工厂每执行一次 = 真的被 import 了一次 */
const anime = {
  factory: vi.fn(),
  animate: vi.fn(),
  createDrawable: vi.fn(),
  stagger: vi.fn(),
}

const animeMockModule = () => {
  anime.factory()
  return {
    animate: anime.animate,
    svg: { createDrawable: anime.createDrawable },
    stagger: anime.stagger,
  }
}

interface FakeDrawable {
  element: Element
  setAttribute: ReturnType<typeof vi.fn>
  draw: string
}

/** 模仿真实 createDrawable：创建时就把描边藏起来（写 pathLength / dasharray / dashoffset） */
function installDrawableMock(): void {
  anime.createDrawable.mockImplementation((targets: Element[] | Element) => {
    const list = Array.isArray(targets) ? targets : [targets]
    return list.map((element) => {
      const setAttribute = vi.fn((name: string, value: string) => {
        if (name !== 'draw') return
        element.setAttribute('pathLength', '1000')
        element.setAttribute('stroke-dasharray', '1000')
        element.setAttribute('stroke-dashoffset', String(Math.round((1 - Number(value.split(' ')[1])) * 1000)))
      })
      setAttribute('draw', '0 0')
      return { element, setAttribute, draw: '0 0' } satisfies FakeDrawable
    })
  })
}

const fakeAnimation = { cancel: vi.fn(), pause: vi.fn(), revert: vi.fn() }

interface FixtureProps {
  options?: Partial<DrawOnRevealOptions>
  withScroller?: boolean
  withSvg?: boolean
  onRef?: (ref: unknown) => void
}

function Fixture({ options, withScroller = true, withSvg = true, onRef }: FixtureProps) {
  const { ref } = useDrawOnReveal<HTMLDivElement>({ selector: 'path, rect, circle, text', ...options })
  onRef?.(ref)
  const container = (
    <div ref={ref} data-testid="container">
      {withSvg && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path d="M1 1h10v10z" />
          <rect x="1" y="1" width="10" height="10" rx="2" />
          <circle cx="12" cy="12" r="10" />
          <text>不是几何元素</text>
        </svg>
      )}
    </div>
  )
  return withScroller ? <div id="top">{container}</div> : container
}

function mount(props: FixtureProps = {}) {
  const view = render(<Fixture {...props} />)
  const container = view.getByTestId('container')
  const elements = Array.from(container.querySelectorAll('path, rect, circle'))
  return { ...view, container, elements }
}

let idle: IdleHandle

beforeEach(() => {
  // 每个用例重新注册 animejs 的 mock：vi.mock 的工厂结果整个文件只算一次（resetModules 也不会清），
  // 这样才能按用例断言「到底有没有 import」
  vi.doUnmock('animejs')
  vi.doMock('animejs', animeMockModule)
  anime.factory.mockReset()
  anime.animate.mockReset().mockReturnValue(fakeAnimation)
  anime.createDrawable.mockReset()
  anime.stagger.mockReset().mockImplementation((amount: number) => vi.fn(() => amount))
  fakeAnimation.cancel.mockReset()
  installDrawableMock()
  installFakeIntersectionObserver()
  stubReducedMotion(false)
  idle = stubIdleCallback()
})

afterEach(() => {
  // vitest.setup.ts 里的 cleanup 比这里的 afterEach 晚执行；卸载会用到 window 上的桩，所以先手动卸载
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  restoreWindow()
})

describe('useDrawOnReveal', () => {
  it('prefers-reduced-motion: 不预取 anime.js、不创建观察者、描边保持原样', async () => {
    stubReducedMotion(true)
    const { container, elements } = mount()

    expect(idle.request).not.toHaveBeenCalled()
    expect(FakeIntersectionObserver.instances).toHaveLength(0)
    await flush()
    expect(anime.factory).not.toHaveBeenCalled()
    expect(container.querySelector('path')).not.toHaveAttribute('pathLength')
    for (const element of elements) expect(element).not.toHaveAttribute('stroke-dasharray')
  })

  it('enabled: false 时同样什么都不做', () => {
    const { container } = mount({ options: { enabled: false } })
    expect(idle.request).not.toHaveBeenCalled()
    expect(FakeIntersectionObserver.instances).toHaveLength(0)
    expect(container.querySelector('path')).not.toHaveAttribute('pathLength')
  })

  it('容器里没有可画的元素时不预取、不观察', () => {
    mount({ withSvg: false })
    expect(idle.request).not.toHaveBeenCalled()
    expect(FakeIntersectionObserver.instances).toHaveLength(0)
  })

  it('浏览器空闲时才动态 import animejs（预取不碰 DOM）', async () => {
    const { container } = mount()
    expect(idle.request).toHaveBeenCalledTimes(1)
    expect(idle.pendingCount()).toBe(1)
    expect(anime.factory).not.toHaveBeenCalled()

    idle.runPending()
    // import() 的 mock 工厂要等模块 runner 转一圈才执行；机器负载高时固定的几拍 macrotask 不够，轮询到它发生为止
    await vi.waitFor(() => expect(anime.factory).toHaveBeenCalledTimes(1))
    await flush()

    expect(anime.createDrawable).not.toHaveBeenCalled()
    expect(container.querySelector('path')).not.toHaveAttribute('pathLength')
  })

  it('没有 requestIdleCallback 的浏览器退回 setTimeout(200ms) 预取', async () => {
    // 去掉 beforeEach 装的假 rIC，回到 happy-dom 原生（没有 rIC）的环境；假定时器要在挂载前装好
    stubWindow('requestIdleCallback', undefined)
    stubWindow('cancelIdleCallback', undefined)
    vi.useFakeTimers()
    mount()
    expect(anime.factory).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    // 同上：定时器到点只代表 import() 被发起，工厂真正执行还要再轮询一下
    await act(async () => {
      await vi.waitFor(() => expect(anime.factory).toHaveBeenCalledTimes(1))
    })
  })

  it('进入视口：只为支持的几何元素创建 drawable，先隐藏再在同一个 tick 里开始画', async () => {
    const { container } = mount()
    const observer = FakeIntersectionObserver.instances[0]
    expect(observer.observe).toHaveBeenCalledWith(container)
    expect(anime.createDrawable).not.toHaveBeenCalled()

    await observer.emit(true)

    expect(anime.createDrawable).toHaveBeenCalledTimes(1)
    const [targets, params] = anime.animate.mock.calls[0] as [FakeDrawable[], Record<string, unknown>]
    expect(targets.map((drawable) => drawable.element.tagName)).toEqual(['path', 'rect', 'circle'])
    expect(container.querySelector('text')).not.toHaveAttribute('pathLength')

    for (const drawable of targets) expect(drawable.setAttribute).toHaveBeenCalledWith('draw', '0 0')

    expect(params.draw).toEqual(['0 0', '0 1'])
    expect(params.ease).toBe('inOutQuad')
    expect(params.duration).toBe(900)
    expect(anime.stagger).toHaveBeenCalledWith(70, { start: 260 })
    expect(params.delay).toBe(anime.stagger.mock.results[0].value)

    // 隐藏必须发生在 animate 之前（中间没有 await，所以是同一个 tick）
    const animateOrder = anime.animate.mock.invocationCallOrder[0]
    for (const drawable of targets) {
      expect(drawable.setAttribute.mock.invocationCallOrder.at(-1)).toBeLessThan(animateOrder)
    }
    // 真实 createDrawable / draw 属性写下的东西现在确实在元素上
    expect(container.querySelector('path')).toHaveAttribute('pathLength', '1000')
    expect(container.querySelector('path')).toHaveAttribute('stroke-dashoffset', '1000')
  })

  it('delay / stagger / duration 透传给 anime.js', async () => {
    mount({ options: { delay: 100, stagger: 10, duration: 500 } })
    await FakeIntersectionObserver.instances[0].emit(true)
    const [, params] = anime.animate.mock.calls[0] as [FakeDrawable[], Record<string, unknown>]
    expect(params.duration).toBe(500)
    expect(anime.stagger).toHaveBeenCalledWith(10, { start: 100 })
  })

  it('预取过的模块在进入视口时直接复用，不会二次 import', async () => {
    mount()
    idle.runPending()
    await flush()
    await FakeIntersectionObserver.instances[0].emit(true)
    expect(anime.factory).toHaveBeenCalledTimes(1)
    expect(anime.animate).toHaveBeenCalledTimes(1)
  })

  describe('IntersectionObserver 的 root / rootMargin', () => {
    it('默认用容器所在的 #top 滚动容器做 root', () => {
      mount()
      const scroller = document.querySelector('#top')
      expect(FakeIntersectionObserver.instances[0].options).toEqual({ root: scroller, rootMargin: '0px' })
    })

    it('不在 #top 里时退回视口（root: null）', () => {
      mount({ withScroller: false })
      expect(FakeIntersectionObserver.instances[0].options).toEqual({ root: null, rootMargin: '0px' })
    })

    it('显式传 root / rootMargin 时原样使用', () => {
      const explicit = document.createElement('div')
      const first = mount({ options: { root: explicit, rootMargin: '0px 0px -18% 0px' } })
      expect(FakeIntersectionObserver.instances[0].options).toEqual({ root: explicit, rootMargin: '0px 0px -18% 0px' })
      first.unmount()

      mount({ options: { root: null } })
      expect(FakeIntersectionObserver.instances[1].options).toEqual({ root: null, rootMargin: '0px' })
    })
  })

  it('未进入视口不触发，进入后才画', async () => {
    mount()
    const observer = FakeIntersectionObserver.instances[0]
    await observer.emit(false)
    expect(anime.animate).not.toHaveBeenCalled()
    expect(anime.createDrawable).not.toHaveBeenCalled()

    await observer.emit(true)
    expect(anime.animate).toHaveBeenCalledTimes(1)
  })

  it('只触发一次：重复进入 / 离开都不会再画', async () => {
    mount()
    const observer = FakeIntersectionObserver.instances[0]
    await observer.emit(true)
    await observer.emit(true)
    await observer.emit(false)
    await observer.emit(true)
    expect(anime.animate).toHaveBeenCalledTimes(1)
    expect(observer.disconnect).toHaveBeenCalled()
    expect(anime.createDrawable).toHaveBeenCalledTimes(1)
  })

  it('卸载：断开观察、取消动画、把描边属性还原成动画前的样子', async () => {
    const { container, elements, unmount } = mount()
    const observer = FakeIntersectionObserver.instances[0]
    await observer.emit(true)
    expect(container.querySelector('path')).toHaveAttribute('pathLength', '1000')

    unmount()

    expect(observer.disconnect).toHaveBeenCalled()
    expect(fakeAnimation.cancel).toHaveBeenCalledTimes(1)
    for (const element of elements) {
      expect(element).not.toHaveAttribute('pathLength')
      expect(element).not.toHaveAttribute('stroke-dasharray')
      expect(element).not.toHaveAttribute('stroke-dashoffset')
    }
  })

  it('卸载时还没进入视口：取消空闲回调，不碰动画', () => {
    const { unmount } = mount()
    const observer = FakeIntersectionObserver.instances[0]
    const idleId = idle.request.mock.results[0].value
    unmount()
    expect(idle.cancel).toHaveBeenCalledWith(idleId)
    expect(observer.disconnect).toHaveBeenCalled()
    expect(anime.animate).not.toHaveBeenCalled()
    expect(fakeAnimation.cancel).not.toHaveBeenCalled()
  })

  it('ref 回调引用稳定，重渲染不会反复重挂', () => {
    const refs: unknown[] = []
    const { rerender } = mount({ onRef: (ref) => refs.push(ref) })
    rerender(<Fixture onRef={(ref) => refs.push(ref)} />)
    rerender(<Fixture onRef={(ref) => refs.push(ref)} />)
    expect(new Set(refs).size).toBe(1)
    expect(FakeIntersectionObserver.instances).toHaveLength(1)
  })

  it('浏览器没有 IntersectionObserver 时直接放弃（描边照常可见）', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const { container } = mount()
    expect(idle.request).not.toHaveBeenCalled()
    expect(container.querySelector('path')).not.toHaveAttribute('pathLength')
  })
})
