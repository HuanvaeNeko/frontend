import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FeaturesSection from '../FeaturesSection'
import {
  FakeIntersectionObserver,
  installFakeIntersectionObserver,
  restoreWindow,
  stubIdleCallback,
  stubReducedMotion,
} from '../draw/__tests__/testUtils'

const anime = vi.hoisted(() => ({
  animate: vi.fn(),
  createDrawable: vi.fn(),
  stagger: vi.fn(),
}))

vi.mock('animejs', () => ({
  animate: anime.animate,
  svg: { createDrawable: anime.createDrawable },
  stagger: anime.stagger,
}))

beforeEach(() => {
  anime.animate.mockReset().mockReturnValue({ cancel: vi.fn() })
  anime.createDrawable.mockReset().mockImplementation((targets: Element[]) => {
    const list = Array.isArray(targets) ? targets : [targets]
    return list.map((element) => ({ element, setAttribute: vi.fn(), draw: '0 0' }))
  })
  anime.stagger.mockReset().mockReturnValue(vi.fn())
  installFakeIntersectionObserver()
  stubReducedMotion(false)
  stubIdleCallback()
})

afterEach(() => {
  // 卸载会用到 window 上的桩，必须赶在 vitest.setup.ts 的 cleanup 之前手动卸载
  cleanup()
  vi.unstubAllGlobals()
  restoreWindow()
})

describe('FeaturesSection 图标描边', () => {
  it('渲染 6 张卡片，图标尺寸和 data-reveal 保持不变', () => {
    const { container } = render(<FeaturesSection />)
    expect(container.querySelectorAll('[data-reveal]')).toHaveLength(6)
    const icons = container.querySelectorAll('svg.lucide')
    expect(icons).toHaveLength(6)
    for (const icon of icons) expect(icon).toHaveClass('h-6', 'w-6')
    // SSR 首屏：没有任何预先隐藏描边的属性
    for (const element of container.querySelectorAll('path, rect, circle')) {
      expect(element).not.toHaveAttribute('pathLength')
      expect(element).not.toHaveAttribute('stroke-dasharray')
    }
  })

  it('观察的是卡片网格，rootMargin 和 GSAP 的 top 82% 对齐', () => {
    const { container } = render(<FeaturesSection />)
    const observer = FakeIntersectionObserver.instances[0]
    const grid = container.querySelector('.grid')
    expect(grid).not.toBeNull()
    expect(observer.observe).toHaveBeenCalledWith(grid)
    expect(observer.options).toEqual({ root: null, rootMargin: '0px 0px -18% 0px' })
    expect(anime.createDrawable).not.toHaveBeenCalled()
  })

  it('进入视口后为全部 15 个图标几何元素（12 path / 2 rect / 1 circle）创建 drawable 并开始画', async () => {
    const { container } = render(<FeaturesSection />)
    await FakeIntersectionObserver.instances[0].emit(true, container.querySelector('.grid') ?? undefined)

    expect(anime.createDrawable).toHaveBeenCalledTimes(1)
    const targets = anime.createDrawable.mock.calls[0][0] as SVGGeometryElement[]
    const countByTag: Record<string, number> = {}
    for (const element of targets) {
      expect(container.contains(element)).toBe(true)
      countByTag[element.tagName] = (countByTag[element.tagName] ?? 0) + 1
    }
    expect(countByTag).toEqual({ path: 12, rect: 2, circle: 1 })

    expect(anime.stagger).toHaveBeenCalledWith(70, { start: 260 })
    const [, params] = anime.animate.mock.calls[0] as [unknown[], Record<string, unknown>]
    expect(params).toMatchObject({ draw: ['0 0', '0 1'], ease: 'inOutQuad', duration: 900 })
  })

  it('prefers-reduced-motion 下不观察、不动画，图标保持 SSR 的完整样子', async () => {
    stubReducedMotion(true)
    const { container } = render(<FeaturesSection />)
    expect(FakeIntersectionObserver.instances).toHaveLength(0)
    expect(container.querySelectorAll('path, rect, circle')).toHaveLength(15)
    expect(anime.createDrawable).not.toHaveBeenCalled()
  })
})
