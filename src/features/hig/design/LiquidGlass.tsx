import { useEffect, useId, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'

/**
 * Liquid Glass 的网页实现。
 *
 * HIG 对这块的要求（见《Materials》）：
 * - 只用在功能层：导航栏、标签栏、侧栏、工具栏、弹层、控件。内容层不要套。
 * - 两种变体不能混用：regular 会模糊并调整背景亮度保证可读；clear 高透明，只给媒体上面的控件。
 * - 着色只给最想让人点的那个（glassProminent）。
 *
 * 网页上拿什么逼近：
 * - 底子是 backdrop-filter 的 blur + saturate + brightness，描边用两层 inset 阴影做出高光边。
 * - 可选的「透镜」：边缘把背后的内容往里折一点（Apple 叫 refraction）。用 SVG feDisplacementMap，
 *   位移图按元素尺寸现画；只有 Chromium 支持 `backdrop-filter: url()`，别的浏览器自动退成普通玻璃。
 *   透镜只给小控件用——大面积的侧栏、弹层开了只会白白费 GPU。
 */

export type GlassVariant = 'regular' | 'clear'

type RestProps = Record<string, unknown>

export interface LiquidGlassProps extends RestProps {
  variant?: GlassVariant
  /** 着色玻璃：底色用强调色，文字变白。只给最显眼的那个按钮。 */
  tinted?: boolean
  /** clear 玻璃压在明亮媒体上时垫一层 35% 暗底。 */
  dim?: boolean
  /** 开启边缘折射（仅 Chromium，且只建议给小控件）。 */
  lens?: boolean
  /** 透镜往里折的深度，像素。默认 24。 */
  lensDepth?: number
  radius?: number | string
  as?: ElementType
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

export function LiquidGlass({
  variant = 'regular',
  tinted = false,
  dim = false,
  lens = false,
  lensDepth = 24,
  radius,
  as: Tag = 'div',
  className,
  style,
  children,
  ...rest
}: LiquidGlassProps) {
  const ref = useRef<HTMLElement | null>(null)
  const lensResult = useLens(lens, lensDepth, ref)
  const classes = ['hig-glass', dim ? 'hig-glass-dim' : '', className ?? ''].filter(Boolean).join(' ')
  const TagEl = Tag as ElementType
  return (
    <TagEl
      ref={ref}
      className={classes}
      data-variant={variant}
      data-tinted={tinted ? 'true' : undefined}
      style={{ borderRadius: typeof radius === 'number' ? `${radius}px` : (radius ?? 'var(--r-capsule)'), ...lensResult.style, ...style }}
      {...rest}
    >
      {lensResult.svg}
      {children}
    </TagEl>
  )
}

interface LensResult {
  style: CSSProperties | undefined
  svg: ReactNode
}

const NO_LENS: LensResult = { style: undefined, svg: null }

/** 降低透明度时不做透镜：位移本身也是一种透明效果，系统要求实色就全实色。 */
function lensBlocked(): boolean {
  if (typeof document !== 'undefined' && document.querySelector('.hig')?.getAttribute('data-reduce-transparency') === 'true') return true
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-transparency: reduce)').matches
}

/**
 * 给元素配一个按尺寸定制的透镜滤镜。
 * 不支持 `backdrop-filter: url()` 的浏览器原样返回空，元素就用 CSS 里的普通玻璃。
 */
export function useLens(enabled: boolean, depth: number, ref: React.RefObject<HTMLElement | null>): LensResult {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const filterId = `hig-lens-${id}`
  const [supported] = useState(
    () => typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('backdrop-filter', `url(#${filterId})`) && !lensBlocked(),
  )
  const [size, setSize] = useState({ width: 0, height: 0, radius: 0 })
  const [mapUrl, setMapUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled || !supported) return
    const el = ref.current
    if (!el) return
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect()
        const radius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height), radius: Math.round(radius) })
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [enabled, supported, ref])

  useEffect(() => {
    if (!enabled || !supported || size.width === 0 || size.height === 0) return
    let cancelled = false
    // 画位移图放到下一帧，避免和布局抢时间。
    const frame = requestAnimationFrame(() => {
      if (cancelled) return
      setMapUrl(drawDisplacementMap(size.width, size.height, size.radius, depth))
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [enabled, supported, size, depth])

  if (!enabled || !supported || !mapUrl) return NO_LENS
  return {
    style: { backdropFilter: `url(#${filterId})`, WebkitBackdropFilter: `url(#${filterId})` },
    svg: (
      <svg width="0" height="0" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true" focusable="false">
        <defs>
          {/* colorInterpolationFilters 必须是 sRGB：位移图里的 128 是「不位移」的中性值，换成 linearRGB 就全偏了。 */}
          <filter id={filterId} filterUnits="userSpaceOnUse" x="0" y="0" width={size.width} height={size.height} colorInterpolationFilters="sRGB">
            <feImage href={mapUrl} x="0" y="0" width={size.width} height={size.height} result="map" preserveAspectRatio="none" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={depth * 1.6} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
    ),
  }
}

/** 圆角矩形的带符号距离：内部为负，边上为 0，外部为正。 */
function roundedRectSdf(x: number, y: number, width: number, height: number, radius: number): number {
  const halfW = (width - 1) / 2
  const halfH = (height - 1) / 2
  const r = Math.min(radius, halfW, halfH)
  const qx = Math.abs(x - halfW) - (halfW - r)
  const qy = Math.abs(y - halfH) - (halfH - r)
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
  const inside = Math.min(Math.max(qx, qy), 0)
  return outside + inside
}

/**
 * 位移图：中性灰 #808080 表示不位移；边缘一圈按「指向内部」的方向偏移红 / 绿通道，
 * 形成边缘放大的透镜感。只算往内 depth 像素的那一圈，中间保持不动。
 */
export function drawDisplacementMap(width: number, height: number, radius: number, depth: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  const image = ctx.createImageData(width, height)
  const data = image.data
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sd = roundedRectSdf(x, y, width, height, radius)
      // 边上 t = 1，往里 depth 像素后降到 0
      const linear = Math.min(Math.max(1 + sd / depth, 0), 1)
      const strength = linear * linear * (3 - 2 * linear)
      // 距离场的梯度指向外，往里折就是取反
      const gx = roundedRectSdf(x + 1, y, width, height, radius) - roundedRectSdf(x - 1, y, width, height, radius)
      const gy = roundedRectSdf(x, y + 1, width, height, radius) - roundedRectSdf(x, y - 1, width, height, radius)
      const len = Math.hypot(gx, gy) || 1
      const i = (y * width + x) * 4
      data[i] = Math.round(128 - 127 * (gx / len) * strength)
      data[i + 1] = Math.round(128 - 127 * (gy / len) * strength)
      data[i + 2] = 128
      data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}
