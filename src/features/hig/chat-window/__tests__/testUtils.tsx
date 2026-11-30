import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { HigPortalProvider } from '../../design'
import type { ChatMessage } from '../fileUtils'

/**
 * HIG 组件在测试里要套一层 `.hig` 根（design token 的作用域）+ HigPortalProvider：
 * Menu / EmojiPopover / 图片灯箱都通过 HigPortal 挂到根节点里面，没有 provider 会掉到 document.body。
 * 不用套 LazyMotion：chat-window 不依赖 m.* 动画。
 */
export function renderHig(ui: ReactElement) {
  return render(
    <div className="hig" data-theme="light">
      <HigPortalProvider>{ui}</HigPortalProvider>
    </div>,
  )
}

let seq = 0

/** 构造一条最小可用的消息；默认是别人发的文本 */
export function makeMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  seq += 1
  const id = overrides.message_uuid ?? `uuid-${seq}`
  return {
    message_uuid: id,
    sender_id: 'bob',
    receiver_id: 'alice',
    message_content: `消息 ${seq}`,
    message_type: 'text',
    file_uuid: null,
    file_url: null,
    file_size: null,
    file_hash: null,
    filename: null,
    content_type: null,
    image_width: null,
    image_height: null,
    seq,
    send_time: '2026-11-30T09:00:00.000Z',
    ...overrides,
  }
}

/**
 * happy-dom 不做布局，scrollHeight / clientHeight 都是 0；用 Object.defineProperty 给容器
 * 装一套可控的尺寸，测试里改 scrollTop 再派发 scroll 事件即可模拟「贴底 / 上翻」。
 */
export function installScrollMetrics(el: Element, metrics: { scrollHeight?: number; clientHeight?: number } = {}) {
  const values = { scrollHeight: metrics.scrollHeight ?? 2000, clientHeight: metrics.clientHeight ?? 500 }
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => values.scrollHeight })
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => values.clientHeight })
  const calls: Array<number | ScrollToOptions> = []
  el.scrollTo = ((options?: number | ScrollToOptions) => {
    calls.push(options ?? el.scrollHeight)
    el.scrollTop = typeof options === 'number' ? options : (options?.top ?? 0)
  }) as Element['scrollTo']
  return {
    values,
    calls,
    /** scrollTop 不是普通属性，直接赋值即可（happy-dom 实现了 setter），这里只是派发 scroll 事件 */
    scrollTo(top: number) {
      el.scrollTop = top
      el.dispatchEvent(new Event('scroll'))
    },
  }
}

export type ScrollMetrics = ReturnType<typeof installScrollMetrics>
