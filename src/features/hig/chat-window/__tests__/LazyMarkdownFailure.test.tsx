import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as LazyModule from '../LazyMarkdown'

/**
 * 渲染器 chunk 加载失败（网络抖动、发版后旧 chunk 被删）时的降级：
 * 消息保持纯文本、卡片保持占位、console.warn 只打一次、错误不往页面抛。
 * 用一个一 import 就抛错的桩模块来模拟；每个用例都重新 import，拿到干净的模块级状态。
 */
const failModule = () => {
  throw new Error('chunk load failed')
}

const MD = '看 [官网](https://example.com)'
let mod: typeof LazyModule
let warn: ReturnType<typeof vi.spyOn>
const MessageMarkdown = (props: { text: string }) => <mod.MessageMarkdown {...props} />
const CardMarkdown = (props: { text: string }) => <mod.CardMarkdown {...props} />

async function flush() {
  for (let i = 0; i < 5; i += 1) await act(async () => {})
}

beforeEach(async () => {
  vi.resetModules()
  vi.doMock('@/components/ui/markdown', failModule)
  mod = await import('../LazyMarkdown')
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  warn.mockRestore()
  cleanup()
})

describe('Markdown 渲染器加载失败', () => {
  it('文本消息：保持纯文本（原文可见），不白屏', async () => {
    const { container } = render(<MessageMarkdown text={MD} />)
    await flush()
    const paragraph = container.querySelector('p')
    expect(paragraph).toHaveTextContent(MD)
    expect(paragraph?.parentElement?.classList.contains('whitespace-pre-wrap')).toBe(true)
    expect(container.querySelector('[data-testid="md-stub"]')).toBeNull()
  })

  it('console.warn 只打一次；之后的消息照常按纯文本画，不再重复告警，也不抛错', async () => {
    render(<MessageMarkdown text={MD} />)
    await flush()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toMatch(/Markdown 渲染器加载失败/)
    render(<MessageMarkdown text="**再来一条**" />)
    await flush()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(screen.getByText('**再来一条**').tagName).toBe('P')
  })

  it('卡片 markdown 节点：占位一直留着，不露原始 Markdown，也不抛错', async () => {
    render(<CardMarkdown text="**重点**" />)
    await flush()
    expect(screen.getByTestId('card-markdown-pending')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText('**重点**')).not.toBeInTheDocument()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('预热失败是静默的：错误被吞掉，不会变成未处理的 rejection', async () => {
    const queued: IdleRequestCallback[] = []
    Object.defineProperty(window, 'requestIdleCallback', {
      configurable: true,
      writable: true,
      value: (cb: IdleRequestCallback) => {
        queued.push(cb)
        return 1
      },
    })
    Object.defineProperty(window, 'cancelIdleCallback', { configurable: true, writable: true, value: () => {} })
    try {
      renderHook(() => mod.useMarkdownPrewarm())
      await flush()
      expect(queued).toHaveLength(1)
      await act(async () => {
        queued[0]({ didTimeout: false, timeRemaining: () => 8 })
      })
      await flush()
      // 预热走的是 console.warn 一条 + 吞掉错误；测试本身没有因为未处理 rejection 而失败
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      // 先卸载（effect 清理还要调用 cancelIdleCallback），再拆掉 window 上的桩
      cleanup()
      delete (window as { requestIdleCallback?: unknown }).requestIdleCallback
      delete (window as { cancelIdleCallback?: unknown }).cancelIdleCallback
    }
  })
})
