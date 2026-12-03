import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as LazyModule from '../LazyMarkdown'

/** 和 `components/ui/markdown` 的 MarkdownProps 同形（那边没有导出这个类型，又不想为一个测试去动它） */
interface MarkdownProps {
  children: string
  className?: string
}

/**
 * 把真正的渲染器（react-markdown + remark/rehype 全家桶）换成一个桩：
 * - factory 是否被调用 = 渲染器 chunk 是否被 import
 * - 桩把 children 原样放进 data-testid="md-stub"（并带上调用方给的 className），方便断言「富文本已经替换上来了」
 * 每个用例都 resetModules + doMock + 重新 import：模块级的 loaded / inflight 缓存不会跨用例串掉，
 * factory 的调用次数也才能如实反映「这个用例有没有 import」。
 */
const mocks = vi.hoisted(() => ({ factory: vi.fn(), render: vi.fn() }))
const stubModule = () => {
  mocks.factory()
  return {
    Markdown: ({ children, className = '' }: MarkdownProps) => {
      mocks.render(children)
      return (
        <div data-testid="md-stub" className={className}>
          {children}
        </div>
      )
    },
  }
}

const MD = '看 [官网](https://example.com)'
const PLAIN = '周末去爬山吗'

let mod: typeof LazyModule
const MessageMarkdown = (props: { text: string }) => <mod.MessageMarkdown {...props} />
const CardMarkdown = (props: { text: string }) => <mod.CardMarkdown {...props} />

async function flush() {
  // 等待 effect / 空闲回调里发起的 import() 落定（mock 模块也在微任务里解析）
  for (let i = 0; i < 5; i += 1) await act(async () => {})
}

beforeEach(async () => {
  vi.resetModules()
  mocks.factory.mockClear()
  mocks.render.mockClear()
  vi.doMock('@/components/ui/markdown', stubModule)
  mod = await import('../LazyMarkdown')
})
afterEach(cleanup)

describe('MessageMarkdown', () => {
  it('纯文本消息：不 import 渲染器，直接按纯文本画（结构和 react-markdown 的段落一致）', async () => {
    render(<MessageMarkdown text={PLAIN} />)
    await flush()
    expect(mocks.factory).not.toHaveBeenCalled()
    const paragraph = screen.getByText(PLAIN)
    expect(paragraph.tagName).toBe('P')
    expect(paragraph.className).toBe('my-2 leading-relaxed')
    const wrapper = paragraph.parentElement as HTMLElement
    expect(wrapper.classList.contains('hig-markdown')).toBe(true)
    // 换行要保留：纯文本靠 white-space: pre-wrap
    expect(wrapper.classList.contains('whitespace-pre-wrap')).toBe(true)
  })

  it('空消息：只有外壳，不 import', async () => {
    render(<MessageMarkdown text="" />)
    await flush()
    expect(mocks.factory).not.toHaveBeenCalled()
    expect(document.querySelector('.hig-markdown')?.children).toHaveLength(0)
  })

  it('Markdown 消息：水合前先按纯文本画，渲染器就绪后原位替换成富文本', async () => {
    const { container } = render(<MessageMarkdown text={MD} />)
    // 第一帧：原文可见（不是空白、不是 loading）
    const raw = screen.getByText(MD)
    expect(raw.tagName).toBe('P')
    const wrapper = raw.parentElement as HTMLElement
    expect(wrapper.classList.contains('whitespace-pre-wrap')).toBe(true)
    await flush()
    expect(mocks.factory).toHaveBeenCalledTimes(1)
    const stub = screen.getByTestId('md-stub')
    // 原位替换：挂到同一个父级、同一个位置，中间没有清空
    expect(stub.parentElement).toBe(container)
    expect(container.children).toHaveLength(1)
    expect(stub.classList.contains('hig-markdown')).toBe(true)
    expect(mocks.render).toHaveBeenCalledWith(MD)
    // 纯文本外壳（带 <p>）已经不在了
    expect(container.querySelector('p')).toBeNull()
  })

  it('渲染器加载完成后再挂载的消息直接是富文本，不再经过纯文本', async () => {
    const first = render(<MessageMarkdown text={MD} />)
    await screen.findByTestId('md-stub')
    first.unmount()
    mocks.render.mockClear()
    const { container } = render(<MessageMarkdown text={MD} />)
    expect(screen.getByTestId('md-stub')).toBeInTheDocument()
    expect(container.querySelector('p')).toBeNull()
    expect(mocks.render).toHaveBeenCalledWith(MD)
    await flush()
    expect(mocks.factory).toHaveBeenCalledTimes(1)
  })
})

describe('CardMarkdown', () => {
  it('卡片 markdown 节点：就绪前显示占位（不露原始 Markdown），就绪后是富文本', async () => {
    const text = '**重点** 看 [文档](https://doc.example)'
    render(<CardMarkdown text={text} />)
    const pending = screen.getByTestId('card-markdown-pending')
    expect(pending).toHaveAttribute('aria-busy', 'true')
    expect(pending.classList.contains('hig-markdown')).toBe(true)
    expect(pending.querySelector('p')).toBeNull()
    expect(screen.queryByText(text)).not.toBeInTheDocument()
    await flush()
    const stub = await screen.findByTestId('md-stub')
    expect(within(stub).getByText(text)).toBeInTheDocument()
    expect(screen.queryByTestId('card-markdown-pending')).not.toBeInTheDocument()
  })
})

describe('useMarkdownPrewarm', () => {
  type Idle = IdleRequestCallback
  let queued: Idle[]
  let cancel: ReturnType<typeof vi.fn>
  const originalRIC = window.requestIdleCallback
  const originalCIC = window.cancelIdleCallback

  function installIdle() {
    queued = []
    cancel = vi.fn()
    Object.defineProperty(window, 'requestIdleCallback', {
      configurable: true,
      writable: true,
      value: (cb: Idle) => {
        queued.push(cb)
        return queued.length
      },
    })
    Object.defineProperty(window, 'cancelIdleCallback', { configurable: true, writable: true, value: cancel })
  }

  function restoreIdle() {
    Object.defineProperty(window, 'requestIdleCallback', { configurable: true, writable: true, value: originalRIC })
    Object.defineProperty(window, 'cancelIdleCallback', { configurable: true, writable: true, value: originalCIC })
  }

  beforeEach(installIdle)
  afterEach(() => {
    // 先卸载（effect 清理还要用 cancelIdleCallback），再把 window 上的桩还原
    cleanup()
    restoreIdle()
  })

  it('水合后等到空闲才在后台 import 渲染器', async () => {
    renderHook(() => mod.useMarkdownPrewarm())
    await flush()
    // 空闲之前不加载
    expect(queued).toHaveLength(1)
    expect(mocks.factory).not.toHaveBeenCalled()
    await act(async () => {
      queued[0]({ didTimeout: false, timeRemaining: () => 8 })
    })
    await waitFor(() => expect(mocks.factory).toHaveBeenCalledTimes(1))
    expect(cancel).not.toHaveBeenCalled()
  })

  it('用户开了省流量（navigator.connection.saveData）就不预热', async () => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })
    try {
      renderHook(() => mod.useMarkdownPrewarm())
      await flush()
      expect(queued).toHaveLength(0)
      expect(mocks.factory).not.toHaveBeenCalled()
    } finally {
      delete (navigator as { connection?: unknown }).connection
    }
  })

  it('空闲回调没触发就卸载：取消回调，不再加载', async () => {
    const { unmount } = renderHook(() => mod.useMarkdownPrewarm())
    await flush()
    expect(queued).toHaveLength(1)
    unmount()
    expect(cancel).toHaveBeenCalledWith(1)
    await flush()
    expect(mocks.factory).not.toHaveBeenCalled()
  })
})
