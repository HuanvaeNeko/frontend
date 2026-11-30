import { describe, expect, it } from 'vitest'
import {
  SVG_GEOMETRY_SELECTOR,
  isDrawableElement,
  restoreStrokes,
  selectDrawableElements,
  snapshotStrokes,
} from '../drawableElements'

const SVG_NS = 'http://www.w3.org/2000/svg'

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag)
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  return element
}

function iconMarkup(): SVGSVGElement {
  const root = svg('svg', { viewBox: '0 0 24 24' })
  root.innerHTML = `
    <path d="M1 1h10v10z"></path>
    <rect x="1" y="1" width="10" height="10" rx="2"></rect>
    <circle cx="12" cy="12" r="10"></circle>
    <line x1="1" y1="1" x2="2" y2="2"></line>
    <polyline points="1,1 2,2"></polyline>
    <polygon points="1,1 2,2 3,3"></polygon>
    <ellipse cx="12" cy="12" rx="10" ry="6"></ellipse>
    <g><path d="M0 0h1v1z"></path></g>
    <text>文字</text>
    <defs><linearGradient id="g"></linearGradient></defs>
  `
  return root
}

describe('isDrawableElement', () => {
  it('path / line / polyline / polygon / rect / circle / ellipse 都可以描边', () => {
    for (const tag of ['path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse'] as const) {
      expect(isDrawableElement(svg(tag))).toBe(true)
    }
  })

  it('svg / g / text / defs / 普通 HTML 元素都不行', () => {
    expect(isDrawableElement(svg('svg'))).toBe(false)
    expect(isDrawableElement(svg('g'))).toBe(false)
    expect(isDrawableElement(svg('text'))).toBe(false)
    expect(isDrawableElement(svg('defs'))).toBe(false)
    expect(isDrawableElement(document.createElement('div'))).toBe(false)
  })

  it('标签名对但运行时没有 getTotalLength（老内核 / 自定义元素）时也不算', () => {
    const path = svg('path')
    Object.defineProperty(path, 'getTotalLength', { value: undefined })
    expect(isDrawableElement(path)).toBe(false)
  })
})

describe('selectDrawableElements', () => {
  it('按文档顺序返回容器内所有几何元素，跳过 <g>、<text>、<defs> 等非几何元素', () => {
    const container = document.createElement('div')
    const root = iconMarkup()
    container.append(root)

    const selected = selectDrawableElements(container, SVG_GEOMETRY_SELECTOR)
    expect(selected.map((element) => element.tagName)).toEqual([
      'path',
      'rect',
      'circle',
      'line',
      'polyline',
      'polygon',
      'ellipse',
      'path',
    ])
    // 嵌套在 <g> 里的 path 也要能选到（lucide 目前都是平铺的，但不该依赖这一点）
    expect(selected.at(-1)?.parentElement?.tagName).toBe('g')
  })

  it('不会把容器外面的元素算进来，也不会包含容器自己', () => {
    const wrapper = document.createElement('div')
    wrapper.innerHTML = '<svg><path d="M0 0"></path></svg>'
    const container = document.createElement('div')
    const nested = iconMarkup()
    container.append(nested)
    wrapper.append(container)

    const selected = selectDrawableElements(container, SVG_GEOMETRY_SELECTOR)
    expect(selected).toHaveLength(8)
    expect(selected.every((element) => container.contains(element))).toBe(true)
  })

  it('selector 只负责缩小范围；传不相关的 selector 得到空数组', () => {
    const container = document.createElement('div')
    container.append(iconMarkup())
    expect(selectDrawableElements(container, 'circle, text')).toHaveLength(1)
    expect(selectDrawableElements(container, '.nothing')).toEqual([])
  })

  it('传入 SVG 根元素当容器也可以', () => {
    const root = iconMarkup()
    expect(selectDrawableElements(root, 'path')).toHaveLength(2)
  })
})

describe('snapshotStrokes / restoreStrokes', () => {
  it('记录并在 restore 时原样还原 pathLength / dasharray / dashoffset / linecap', () => {
    const path = svg('path', { pathLength: '1000', 'stroke-dasharray': '4 2', 'stroke-dashoffset': '1' })
    path.style.strokeLinecap = 'round'
    const circle = svg('circle')

    const states = snapshotStrokes([path, circle])
    expect(states[0]).toMatchObject({ pathLength: '1000', dasharray: '4 2', dashoffset: '1', linecap: 'round' })
    expect(states[1]).toMatchObject({ pathLength: null, dasharray: null, dashoffset: null, linecap: '' })

    // 模拟 anime.js 描边到一半
    path.setAttribute('pathLength', '1000')
    path.setAttribute('stroke-dasharray', '1000')
    path.setAttribute('stroke-dashoffset', '500')
    path.style.strokeLinecap = 'butt'
    circle.setAttribute('pathLength', '1000')
    circle.setAttribute('stroke-dasharray', '1000')
    circle.setAttribute('stroke-dashoffset', '1000')
    circle.style.strokeLinecap = 'butt'

    restoreStrokes(states)

    expect(path.getAttribute('pathLength')).toBe('1000')
    expect(path.getAttribute('stroke-dasharray')).toBe('4 2')
    expect(path.getAttribute('stroke-dashoffset')).toBe('1')
    expect(path.style.strokeLinecap).toBe('round')
    // 原本没有的属性要删掉而不是写成空串
    expect(circle.hasAttribute('pathLength')).toBe(false)
    expect(circle.hasAttribute('stroke-dasharray')).toBe(false)
    expect(circle.hasAttribute('stroke-dashoffset')).toBe(false)
    expect(circle.style.strokeLinecap).toBe('')
  })
})
