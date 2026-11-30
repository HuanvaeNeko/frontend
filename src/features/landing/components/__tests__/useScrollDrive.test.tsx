import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { useScrollDrive } from '../useScrollDrive'

/**
 * useScrollDrive 是 GSAP 在落地页的唯一入口：把「元素滚过视口」变成 drive.progress。
 * 这里不验证滚动本身（ScrollTrigger 的事），只钉住三条契约：
 * - 触发器挂在元素上、scroller 指向 <main id="top">、进度对象是返回的那个 drive；
 * - 减少动态效果时不去加载 GSAP，progress 直接为 1（消费方画完成态的静帧）；
 * - 卸载时把 tween 和 ScrollTrigger 一起收掉，不留全局触发器。
 */

type TweenLike = { kill: () => void; scrollTrigger?: { kill: () => void } }

const killTween = vi.fn()
const killTrigger = vi.fn()
const gsapTo = vi.fn<(target: { progress: number }, config: Record<string, unknown>) => TweenLike>(() => ({
  kill: killTween,
  scrollTrigger: { kill: killTrigger },
}))
const registerPlugin = vi.fn()
const ScrollTrigger = {}

vi.mock('gsap', () => ({ default: { to: gsapTo, registerPlugin } }))
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger }))

function Probe({ start, end }: { start?: string; end?: string }) {
  const { ref, drive } = useScrollDrive<HTMLDivElement>({ start, end })
  return (
    <div>
      <div id="top" />
      <div ref={ref} data-testid="panel">
        {Math.round(drive.progress * 100)}
      </div>
    </div>
  )
}

/** happy-dom 里 window 不是 globalThis，组件读的是 window.matchMedia，要直接改 window 上的 */
const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia')
function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    value: vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    configurable: true,
    writable: true,
  })
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  document.documentElement.classList.remove('reduce-motion')
  stubMatchMedia(false)
})

afterEach(() => {
  if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia)
  else Reflect.deleteProperty(window, 'matchMedia')
})

describe('useScrollDrive', () => {
  it('把 GSAP tween 挂到元素上：目标是返回的 drive，scroller 指向 #top，起止点原样透传', async () => {
    const { getByTestId } = render(<Probe start="top 90%" end="center 45%" />)
    await flush()

    expect(registerPlugin).toHaveBeenCalledWith(ScrollTrigger)
    expect(gsapTo).toHaveBeenCalledTimes(1)
    const [target, config] = gsapTo.mock.calls[0]
    const trigger = config.scrollTrigger as Record<string, unknown>

    expect(trigger.trigger).toBe(getByTestId('panel'))
    expect(trigger.scroller).toBe(document.getElementById('top'))
    expect(trigger.start).toBe('top 90%')
    expect(trigger.end).toBe('center 45%')
    expect(trigger.scrub).toBe(0.6)
    expect(config.ease).toBe('none')

    // GSAP 滚动时改的就是这个对象；消费方读到的 progress 与之同步
    target.progress = 0.42
    expect(getByTestId('panel')).toHaveTextContent('0')
  })

  it('减少动态效果：不加载 GSAP，progress 直接为 1', async () => {
    stubMatchMedia(true)
    const { getByTestId } = render(<Probe />)
    await flush()

    expect(gsapTo).not.toHaveBeenCalled()
    expect(getByTestId('panel')).toHaveTextContent('100')
  })

  it('界面里关了「界面动画」（reduce-motion 类）同样视为减少动态效果', async () => {
    document.documentElement.classList.add('reduce-motion')
    const { getByTestId } = render(<Probe />)
    await flush()

    expect(gsapTo).not.toHaveBeenCalled()
    expect(getByTestId('panel')).toHaveTextContent('100')
  })

  it('卸载时收掉 tween 和 ScrollTrigger', async () => {
    const { unmount } = render(<Probe />)
    await flush()
    unmount()

    expect(killTrigger).toHaveBeenCalledTimes(1)
    expect(killTween).toHaveBeenCalledTimes(1)
  })
})
