import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { I18nProvider } from '@/i18n/I18nProvider'
import { messages } from '@/i18n/messages'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import MomentsSection, { MOMENT_SCENES, bandFor } from '../MomentsSection'

// 这里只验证布局选择与「进度 → 步骤 / 场景」的映射；产品窗口本身在 happy-dom 里卸载时会卡死
// （useLens 的 ResizeObserver 回调），而且它有自己的测试（LandingPage.test），所以换成一个同合同的占位
vi.mock('../../showcase/ShowcaseWindow', () => ({
  default: ({ scene, variant }: { scene: string; variant?: string }) =>
    createElement('div', { 'data-testid': 'showcase-window', 'data-scene': scene, 'data-variant': variant }),
}))

/**
 * 功能区的两种布局必须在挂载后按环境选对：
 * - 减少动态效果 / 手机 / 关掉动画 → 堆叠卡片，四个窗口都在，不碰 GSAP；
 * - 桌面 + 允许动效 → 钉住的一屏，只有一个窗口，GSAP 的进度回调把滚动进度映射成当前步骤。
 * bandFor 是纯函数，顺便把迟滞逻辑钉死。
 */

const gsapTo = vi.fn<(target: { progress: number }, config: Record<string, unknown>) => { kill: () => void }>(() => ({ kill: vi.fn() }))
vi.mock('gsap', () => ({ default: { to: gsapTo, registerPlugin: vi.fn() } }))
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }))

const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia')

/** happy-dom 里 window 不是 globalThis，组件读的是 window.matchMedia，要直接改 window 上的 */
function stubMedia({ width, reduceMotion }: { width: number; reduceMotion: boolean }) {
  Object.defineProperty(window, 'matchMedia', {
    value: vi.fn((query: string) => {
      const min = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0)
      const matches = query.includes('prefers-reduced-motion') ? reduceMotion : width >= min
      return { matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    }),
    configurable: true,
    writable: true,
  })
}

function mountMoments() {
  const view = render(
    <I18nProvider initialLocale="zh-CN">
      <MomentsSection />
    </I18nProvider>,
  )
  return { ...view, section: view.container.querySelector<HTMLElement>('#features') }
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  useSettingsStore.setState({ theme: 'auto', language: 'zh-CN', animationsEnabled: true })
})

afterEach(() => {
  cleanup()
  if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia)
})

describe('bandFor', () => {
  it('把进度切成等份', () => {
    expect(bandFor(0, 0, 4)).toBe(0)
    expect(bandFor(0.3, 0, 4)).toBe(1)
    expect(bandFor(0.6, 1, 4)).toBe(2)
    expect(bandFor(1, 2, 4)).toBe(3)
    expect(bandFor(7, 0, 4)).toBe(3)
    expect(bandFor(-1, 2, 4)).toBe(0)
  })

  it('在段边界 2% 以内不来回切（迟滞）', () => {
    expect(bandFor(0.26, 0, 4)).toBe(0)
    expect(bandFor(0.27, 0, 4)).toBe(1)
    expect(bandFor(0.24, 1, 4)).toBe(1)
    expect(bandFor(0.22, 1, 4)).toBe(0)
  })
})

describe('MomentsSection 布局', () => {
  it('减少动态效果（系统设置）→ 不钉住，四张卡片各带一个固定场景的窗口，不加载 GSAP', async () => {
    stubMedia({ width: 1440, reduceMotion: true })
    const { section } = mountMoments()
    await flush()
    expect(section?.dataset.layout).toBe('stacked')
    const windows = screen.getAllByTestId('showcase-window')
    expect(windows.map((w) => w.getAttribute('data-scene'))).toEqual([...MOMENT_SCENES])
    expect(windows.every((w) => w.getAttribute('data-variant') === 'card')).toBe(true)
    for (const scene of MOMENT_SCENES) expect(screen.getByRole('heading', { level: 3, name: messages['zh-CN'].landing.moments[scene].title }))
    expect(gsapTo).not.toHaveBeenCalled()
    expect(section?.querySelector('.landing-cards[data-reveal-armed]')).toBeNull()
  })

  it('系统允许动效但 app 里关了动画 → 同样堆叠', async () => {
    stubMedia({ width: 1440, reduceMotion: false })
    useSettingsStore.setState({ animationsEnabled: false })
    const { section } = mountMoments()
    await flush()
    expect(section?.dataset.layout).toBe('stacked')
    expect(screen.getAllByTestId('showcase-window')).toHaveLength(4)
    expect(gsapTo).not.toHaveBeenCalled()
  })

  it('手机宽度 → 堆叠，不钉住', async () => {
    stubMedia({ width: 390, reduceMotion: false })
    const { section } = mountMoments()
    await flush()
    expect(section?.dataset.layout).toBe('stacked')
    expect(screen.getAllByTestId('showcase-window')).toHaveLength(4)
    expect(gsapTo).not.toHaveBeenCalled()
  })

  it('桌面 + 允许动效 → 钉住的一屏，只有一个窗口，GSAP 进度驱动当前步骤和场景', async () => {
    stubMedia({ width: 1440, reduceMotion: false })
    const { section } = mountMoments()
    await flush()
    expect(section?.dataset.layout).toBe('pinned')
    expect(screen.getAllByTestId('showcase-window')).toHaveLength(1)
    expect(gsapTo).toHaveBeenCalledTimes(1)

    const [drive, config] = gsapTo.mock.calls[0]
    expect(config.scrollTrigger).toMatchObject({ trigger: section, start: 'top top', end: 'bottom bottom', scrub: 0.5 })
    // onUpdate 挂在补间上（scrub 有平滑时触发器上的 onUpdate 会慢半拍）
    const { onUpdate } = config as { onUpdate: () => void }
    expect(config.scrollTrigger).not.toHaveProperty('onUpdate')
    expect(section?.querySelector('.landing-step[data-active="true"]')?.textContent).toContain('01')

    act(() => {
      drive.progress = 0.9
      onUpdate()
    })
    expect(section?.querySelectorAll('.landing-step[data-active="true"]')).toHaveLength(1)
    expect(section?.querySelector('.landing-step[data-active="true"]')?.textContent).toContain('04')
    expect(screen.getByTestId('showcase-window').getAttribute('data-scene')).toBe('sync')

    act(() => {
      drive.progress = 0.1
      onUpdate()
    })
    expect(section?.querySelector('.landing-step[data-active="true"]')?.textContent).toContain('01')
    expect(screen.getByTestId('showcase-window').getAttribute('data-scene')).toBe('chat')
  })
})
