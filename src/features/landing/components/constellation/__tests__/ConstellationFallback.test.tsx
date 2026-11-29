import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import ConstellationFallback from '../ConstellationFallback'

// 描边动画（anime.js 预取 + IntersectionObserver）在 draw/__tests__ 里有自己的测试，这里只要容器
vi.mock('../../draw', () => ({ useDrawOnReveal: () => ({ ref: vi.fn() }) }))

/** happy-dom 没有布局：把容器固定成 800×400，模型按这个尺寸算节点 */
const sizeDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
function stubSize(width: number, height: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { get: () => width, configurable: true })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { get: () => height, configurable: true })
}

/**
 * SVG 静帧是 canvas 版在受限设备上的替身：同一套模型、同一张完成态的图。
 * 钉住：链路和节点都来自模型（数量对得上）、链路带 anime.js 要找的类名、纯装饰不进无障碍树。
 */

beforeEach(() => {
  stubSize(800, 400)
})

afterEach(() => {
  cleanup()
  if (sizeDescriptor) Object.defineProperty(HTMLElement.prototype, 'clientWidth', sizeDescriptor)
  else Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
  Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
})

describe('ConstellationFallback', () => {
  it('按容器尺寸画出模型的节点与链路，链路带 constellation-link 供描边动画选中', () => {
    const { container } = render(<ConstellationFallback isDark={false} />)

    const host = container.firstElementChild as HTMLElement
    expect(host).toHaveAttribute('aria-hidden', 'true')

    const lines = host.querySelectorAll('line.constellation-link')
    const circles = host.querySelectorAll('circle')
    expect(lines.length).toBeGreaterThan(20)
    expect(circles.length).toBeGreaterThanOrEqual(36)
    expect(host.querySelector('svg')).toHaveAttribute('viewBox', '0 0 800 400')

    // 所有坐标都落在 viewBox 里
    for (const circle of circles) {
      expect(Number(circle.getAttribute('cx'))).toBeGreaterThanOrEqual(0)
      expect(Number(circle.getAttribute('cx'))).toBeLessThanOrEqual(800)
      expect(Number(circle.getAttribute('cy'))).toBeGreaterThanOrEqual(0)
      expect(Number(circle.getAttribute('cy'))).toBeLessThanOrEqual(400)
    }
  })

  it('深色模式换配色（链路是 sky-400）', () => {
    const { container } = render(<ConstellationFallback isDark />)
    const link = container.querySelector('line.constellation-link')
    expect(link).toHaveAttribute('stroke', '#38bdf8')
  })
})
