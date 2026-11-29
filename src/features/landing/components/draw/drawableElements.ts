/**
 * 哪些 SVG 元素可以被 anime.js「描边画出来」。
 *
 * anime.js 的 `svg.createDrawable()` 走的是 SVGGeometryElement 那一套：给元素写 `pathLength`、
 * `stroke-dasharray`、`stroke-dashoffset` 三个属性来控制画了多少。所以能画的恰好是
 * path / line / polyline / polygon / rect / circle / ellipse 这几种几何元素（lucide 图标
 * 里除了 `<path>`，还会出现 `<rect>`（圆角方框）和 `<circle>`（地球仪））。
 * `<svg>`、`<g>`、`<text>`、`<defs>` 这些没有 `getTotalLength`，交给 createDrawable 只会出错，
 * 必须在这里就筛掉——按「有没有 getTotalLength 函数」判断，比枚举标签名更贴近运行时事实
 * （自定义元素、将来新增的几何子类都能自动覆盖），而且在 happy-dom 里也能单测。
 */
const DRAWABLE_TAG_NAMES = new Set(['path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse'])

/** 常见的 SVG 几何元素选择器，配合容器做 querySelectorAll 用；真正能不能画仍以 isDrawableElement 为准 */
export const SVG_GEOMETRY_SELECTOR = 'path, line, polyline, polygon, rect, circle, ellipse'

export function isDrawableElement(element: Element): element is SVGGeometryElement {
  if (!DRAWABLE_TAG_NAMES.has(element.tagName.toLowerCase())) return false
  // 标签名对上之后再看运行时：非浏览器 DOM 可能没实现这个方法，那就别交给 anime
  return typeof (element as SVGGeometryElement).getTotalLength === 'function'
}

/**
 * 在容器里找出所有能被描边的 SVG 几何元素（按文档顺序）。
 * 纯函数、不依赖 anime.js，方便单测；返回的数组可以直接喂给 `svg.createDrawable()`。
 */
export function selectDrawableElements(container: Element, selector: string): SVGGeometryElement[] {
  return Array.from(container.querySelectorAll(selector)).filter(isDrawableElement)
}

/** anime.js 描边过程中会改写的几个属性，动画开始前记一份，清理时原样还回去 */
export interface StrokeState {
  element: SVGGeometryElement
  pathLength: string | null
  dasharray: string | null
  dashoffset: string | null
  /** 行内 style 里的 stroke-linecap（createDrawable 在「完全隐藏」那一帧会临时改成 butt） */
  linecap: string
}

export function snapshotStrokes(elements: SVGGeometryElement[]): StrokeState[] {
  return elements.map((element) => ({
    element,
    pathLength: element.getAttribute('pathLength'),
    dasharray: element.getAttribute('stroke-dasharray'),
    dashoffset: element.getAttribute('stroke-dashoffset'),
    linecap: element.style.strokeLinecap,
  }))
}

/**
 * 把元素恢复成动画开始前的样子（通常是 SSR 刚渲染出来的状态：描边完整可见）。
 * anime 的 `revert()` 对 `draw` 这种代理属性是空操作（它只删一个并不存在的 draw 属性，
 * dasharray / dashoffset 原样留着），所以卸载或中途关掉动效时得自己还原，
 * 否则描边会永远停在那个时刻的半截状态。
 */
export function restoreStrokes(states: StrokeState[]): void {
  for (const { element, pathLength, dasharray, dashoffset, linecap } of states) {
    restoreAttribute(element, 'pathLength', pathLength)
    restoreAttribute(element, 'stroke-dasharray', dasharray)
    restoreAttribute(element, 'stroke-dashoffset', dashoffset)
    element.style.strokeLinecap = linecap
  }
}

function restoreAttribute(element: Element, name: string, value: string | null): void {
  if (value === null) element.removeAttribute(name)
  else element.setAttribute(name, value)
}
