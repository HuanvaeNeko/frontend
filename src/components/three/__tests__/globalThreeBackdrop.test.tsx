import { act, render } from '@testing-library/react'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import GlobalThreeBackdrop, { backdropBlockedByDevice } from '../GlobalThreeBackdrop'

// 场景本体是 538 KB 的 three.js chunk，这里只验证「什么时候去 import 它」，不验证渲染
vi.mock('../backdropScene', () => ({ mountBackdrop: vi.fn(() => vi.fn()) }))

const mountBackdrop = vi.mocked(await import('../backdropScene')).mountBackdrop

/** 接管 requestIdleCallback：组件把 import 推到空闲时机，测试里手动触发 */
let idle: (() => void) | null = null
async function flushIdle() {
  // 组件在空闲回调里 import('./backdropScene').then(mountBackdrop)：让这个 promise 链在 act 里跑完
  await act(async () => {
    idle?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
let media: Record<string, boolean>

/**
 * happy-dom 环境里 `window` 不是 globalThis：vi.stubGlobal 只改 globalThis，组件读的
 * `window.xxx` 看不到。所以直接往 window 上 defineProperty，afterAll 再恢复原值。
 */
const originals = new Map<string, PropertyDescriptor | undefined>()
function stubWindow(name: string, value: unknown) {
  if (!originals.has(name)) originals.set(name, Object.getOwnPropertyDescriptor(window, name))
  Object.defineProperty(window, name, { value, configurable: true, writable: true })
}

beforeEach(() => {
  idle = null
  media = {}
  stubWindow('requestIdleCallback', (cb: () => void) => {
    idle = cb
    return 1
  })
  stubWindow('cancelIdleCallback', () => {})
  stubWindow('matchMedia', (query: string) => ({ matches: media[query] ?? false, media: query }))
  stubWindow('WebGLRenderingContext', function WebGLRenderingContext() {})
  stubWindow('innerWidth', 1440)
  useSettingsStore.getState().resetSettings()
  vi.mocked(mountBackdrop).mockClear()
})

// 不能在 afterEach 里恢复：RTL 的 cleanup（vitest.setup.ts）会触发 effect 清理，
// 那时还要有 cancelIdleCallback 可调；顺序问题，所以统一放到 afterAll
afterAll(() => {
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(window, name, descriptor)
    else Reflect.deleteProperty(window, name)
  }
  originals.clear()
})

function setNavigator(name: 'connection' | 'deviceMemory', value: unknown) {
  Object.defineProperty(navigator, name, { value, configurable: true })
}

function renderAt(path: string) {
  const router = createMemoryRouter([{ path: '*', element: <GlobalThreeBackdrop /> }], { initialEntries: [path] })
  return render(<RouterProvider router={router} />)
}

describe('backdropBlockedByDevice —— 受限设备不加载 three', () => {
  const desktop = { deviceMemory: 8, connection: { saveData: false } }
  const wide = { innerWidth: 1440, matchMedia: () => ({ matches: false }) } as unknown as Window
  const coarseNarrow = {
    innerWidth: 390,
    matchMedia: (q: string) => ({ matches: q === '(pointer: coarse)' }),
  } as unknown as Window

  it('桌面 / 没有这些字段的浏览器（iOS Safari、Firefox）→ 加载', () => {
    expect(backdropBlockedByDevice({} as never, wide)).toBe(false)
    expect(backdropBlockedByDevice(desktop as never, wide)).toBe(false)
  })

  it('省流量模式 → 不加载（哪怕其他条件都很宽裕）', () => {
    expect(backdropBlockedByDevice({ ...desktop, connection: { saveData: true } } as never, wide)).toBe(true)
  })

  it('deviceMemory 存在且 < 4 GB → 不加载；≥ 4 或没有该字段 → 加载', () => {
    expect(backdropBlockedByDevice({ ...desktop, deviceMemory: 2 } as never, wide)).toBe(true)
    expect(backdropBlockedByDevice({ ...desktop, deviceMemory: 4 } as never, wide)).toBe(false)
    expect(backdropBlockedByDevice({ connection: { saveData: false } } as never, wide)).toBe(false)
  })

  it('小屏触屏（粗指针 + 视口 < 1024）→ 不加载；粗指针但宽屏、或窄屏但鼠标 → 加载', () => {
    expect(backdropBlockedByDevice(desktop as never, coarseNarrow)).toBe(true)
    expect(backdropBlockedByDevice(desktop as never, { ...coarseNarrow, innerWidth: 1024 } as unknown as Window)).toBe(false)
    expect(backdropBlockedByDevice(desktop as never, { innerWidth: 390, matchMedia: () => ({ matches: false }) } as unknown as Window)).toBe(false)
  })
})

describe('GlobalThreeBackdrop —— 什么时候加载 backdropScene', () => {
  it('首页 / 下载页：落地页自带 HIG 壁纸 + p5 星空，下载页是同一套玻璃层，都不再叠 three 粒子', async () => {
    const home = renderAt('/')
    await flushIdle()
    expect(mountBackdrop).not.toHaveBeenCalled()
    home.unmount()

    renderAt('/downloads')
    await flushIdle()
    expect(mountBackdrop).not.toHaveBeenCalled()
  })

  it('对照：同样的桌面条件下 /app 之外的页面（这里是 /about）会加载（下面几条「不加载」才说明是门控在起作用）', async () => {
    renderAt('/about')
    await flushIdle()
    expect(mountBackdrop).toHaveBeenCalledTimes(1)
  })

  it('/app 之外的页面加载 other 变体；prefers-reduced-motion 只是关动效，不是不加载', async () => {
    media['(prefers-reduced-motion: reduce)'] = true
    renderAt('/about')
    await flushIdle()
    expect(mountBackdrop).toHaveBeenCalledTimes(1)
    expect(mountBackdrop.mock.calls[0]?.[1]).toMatchObject({ variant: 'other', enableMotion: false })
  })

  it('/app（HIG 界面）：开了粒子背景也不加载，登录页、聊天页、会议页都不叠这层装饰', async () => {
    for (const path of ['/app/login', '/app/chat/f-bob', '/app/video-meeting']) {
      const view = renderAt(path)
      await flushIdle()
      expect(mountBackdrop).not.toHaveBeenCalled()
      view.unmount()
    }
    renderAt('/app/chat')
    await flushIdle()
    expect(mountBackdrop).not.toHaveBeenCalled()
  })

  it.each([
    ['省流量', () => setNavigator('connection', { saveData: true })],
    ['deviceMemory < 4', () => setNavigator('deviceMemory', 2)],
    [
      '小屏触屏',
      () => {
        stubWindow('innerWidth', 390)
        media['(pointer: coarse)'] = true
      },
    ],
  ])('受限设备（%s）：空闲时也不加载', async (_name, constrain) => {
    constrain()
    renderAt('/about')
    await flushIdle()
    expect(mountBackdrop).not.toHaveBeenCalled()
  })

  it('没有 WebGL 就不加载', async () => {
    stubWindow('WebGLRenderingContext', undefined)
    renderAt('/about')
    await flushIdle()
    expect(mountBackdrop).not.toHaveBeenCalled()
  })

  it('外壳 div 照常渲染（aria-hidden、固定定位），受限设备也一样', () => {
    setNavigator('connection', { saveData: true })
    const { container } = renderAt('/about')
    const el = container.firstElementChild as HTMLElement
    expect(el).toHaveAttribute('aria-hidden', 'true')
    expect(el.className).toContain('pointer-events-none')
    expect(el.style.opacity).toBe('0.34')
  })
})
