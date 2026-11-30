/**
 * useDrawOnReveal / FeaturesSection 描边测试共用的工具：
 * - 假的 IntersectionObserver（happy-dom 的那个永远不会触发回调）；
 * - 往 window 上临时挂 matchMedia / requestIdleCallback（happy-dom 没有 rIC）并在用例后恢复。
 */
import { vi } from 'vitest'
import { act } from '@testing-library/react'

export class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []

  readonly observe = vi.fn()
  readonly unobserve = vi.fn()
  readonly disconnect = vi.fn()
  readonly takeRecords = vi.fn(() => [])

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit | undefined,
  ) {
    FakeIntersectionObserver.instances.push(this)
  }

  /** 模拟浏览器报告一次交叉状态；等动态 import 之类的微任务跑完再返回 */
  async emit(isIntersecting: boolean, target?: Element): Promise<void> {
    const entry = { isIntersecting, target: target ?? null } as unknown as IntersectionObserverEntry
    await act(async () => {
      this.callback([entry], this as unknown as IntersectionObserver)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

export function installFakeIntersectionObserver(): void {
  FakeIntersectionObserver.instances = []
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
}

const windowOriginals = new Map<string, PropertyDescriptor | undefined>()

/** 直接改 window 上的属性（这个环境里 window === globalThis，但统一走 defineProperty 以便恢复原值） */
export function stubWindow(name: string, value: unknown): void {
  if (!windowOriginals.has(name)) windowOriginals.set(name, Object.getOwnPropertyDescriptor(window, name))
  Object.defineProperty(window, name, { value, configurable: true, writable: true })
}

export function restoreWindow(): void {
  for (const [name, descriptor] of windowOriginals) {
    if (descriptor) Object.defineProperty(window, name, descriptor)
    else Reflect.deleteProperty(window, name)
  }
  windowOriginals.clear()
}

/** 让 prefers-reduced-motion 命中或不命中；返回 matchMedia 的 spy */
export function stubReducedMotion(reduced: boolean) {
  const matchMedia = vi.fn((query: string) => ({
    matches: reduced,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
  stubWindow('matchMedia', matchMedia)
  return matchMedia
}

/** 假的 requestIdleCallback：回调先攒着，测试里手动触发 */
export interface IdleHandle {
  request: ReturnType<typeof vi.fn>
  cancel: ReturnType<typeof vi.fn>
  runPending(): void
  pendingCount(): number
}

export function stubIdleCallback(): IdleHandle {
  let nextId = 1
  const pending = new Map<number, () => void>()
  const request = vi.fn((callback: () => void) => {
    const id = nextId
    nextId += 1
    pending.set(id, callback)
    return id
  })
  const cancel = vi.fn((id: number) => {
    pending.delete(id)
  })
  stubWindow('requestIdleCallback', request)
  stubWindow('cancelIdleCallback', cancel)
  return {
    request,
    cancel,
    runPending() {
      const callbacks = [...pending.values()]
      pending.clear()
      act(() => {
        for (const callback of callbacks) callback()
      })
    },
    pendingCount: () => pending.size,
  }
}

/** 跑完已排队的微任务 + 定时器 */
export async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
