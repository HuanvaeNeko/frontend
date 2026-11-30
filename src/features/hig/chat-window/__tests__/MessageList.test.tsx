import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { HigPortalProvider } from '../../design'
import { i18nFactory } from './chatMocks'
import { installScrollMetrics, makeMessage, renderHig } from './testUtils'

// MessageList 只用到 useI18n，不碰 store / 路由
vi.mock('@/i18n/I18nProvider', () => i18nFactory())

import { MessageList } from '../MessageList'

const ME = 'alice'

function renderList(messages: ReturnType<typeof makeMessage>[], extra: Partial<Parameters<typeof MessageList>[0]> = {}) {
  const onLoadMore = vi.fn()
  const onRetry = vi.fn()
  const onDownload = vi.fn()
  const utils = renderHig(
    <MessageList
      messages={messages}
      currentUserId={ME}
      conversationType="friend"
      conversationKey="friend-bob"
      loading={false}
      hasMore={false}
      loadingMore={false}
      statusOf={() => undefined}
      onRetry={onRetry}
      onDownload={onDownload}
      onLoadMore={onLoadMore}
      {...extra}
    />,
  )
  const container = screen.getByTestId('message-scroll-container')
  return { ...utils, container, onLoadMore, onRetry, onDownload, rerender: utils.rerender }
}

describe('MessageList 渲染', () => {

  it('区分自己 / 对方的气泡，并渲染日期分割线', () => {
    renderList([
      makeMessage({ message_uuid: 'a1', sender_id: 'bob', message_content: '昨天见', send_time: '2026-11-29T10:00:00.000Z' }),
      makeMessage({ message_uuid: 'a2', sender_id: ME, message_content: '好', send_time: '2026-11-29T10:01:00.000Z' }),
      makeMessage({ message_uuid: 'a3', sender_id: 'bob', message_content: '今天呢', send_time: '2026-11-30T09:00:00.000Z' }),
    ])
    const rows = screen.getAllByTestId('message-row')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveAttribute('data-sender', 'other')
    expect(rows[1]).toHaveAttribute('data-sender', 'self')
    expect(rows[2]).toHaveAttribute('data-sender', 'other')
    expect(within(rows[1]).getByTestId('message-bubble')).toHaveTextContent('好')
    // iMessage 风格：自己的气泡是蓝色（data-own），对方是灰色（无 data-own）
    expect(within(rows[1]).getByTestId('message-bubble')).toHaveAttribute('data-own', 'true')
    expect(within(rows[0]).getByTestId('message-bubble')).not.toHaveAttribute('data-own')
    // 两天 → 两条分割线
    expect(screen.getAllByTestId('day-divider')).toHaveLength(2)
  })

  it('群聊里连续同一个人的消息只显示一次头像和名字', () => {
    renderList(
      [
        makeMessage({ message_uuid: 'g1', sender_id: 'bob', sender_nickname: 'Bob', send_time: '2026-11-30T09:00:00.000Z' }),
        makeMessage({ message_uuid: 'g2', sender_id: 'bob', sender_nickname: 'Bob', send_time: '2026-11-30T09:01:00.000Z' }),
        makeMessage({ message_uuid: 'g3', sender_id: 'carol', sender_nickname: 'Carol', send_time: '2026-11-30T09:02:00.000Z' }),
        makeMessage({ message_uuid: 'g4', sender_id: ME, message_content: '收到', send_time: '2026-11-30T09:03:00.000Z' }),
      ],
      { conversationType: 'group', conversationKey: 'group-hiking' },
    )
    const names = screen.getAllByTestId('sender-name').map((el) => el.textContent)
    expect(names).toEqual(['Bob', 'Carol'])
    const rows = screen.getAllByTestId('message-row')
    expect(rows[3]).toHaveAttribute('data-sender', 'self')
    expect(within(rows[3]).queryByTestId('sender-name')).toBeNull()
  })

  it('系统消息和撤回消息走居中的提示样式', () => {
    renderList(
      [
        makeMessage({ message_uuid: 's1', message_type: 'system' as never, message_content: 'Carol 加入了群聊' }),
        makeMessage({ message_uuid: 'r1', message_content: '秘密', is_recalled: true }),
        makeMessage({ message_uuid: 'r2', sender_id: ME, message_content: '我的秘密', is_recalled: true }),
      ],
      { conversationType: 'group', conversationKey: 'group-hiking' },
    )
    expect(screen.getByTestId('system-message')).toHaveTextContent('Carol 加入了群聊')
    const recalled = screen.getAllByTestId('recalled-message')
    expect(recalled).toHaveLength(2)
    expect(recalled[1]).toHaveTextContent('chat.window.youRecalled')
    expect(screen.queryByTestId('message-bubble')).toBeNull()
  })

  it('发送中 / 失败状态：失败可重试', () => {
    const failed = makeMessage({ message_uuid: 'f1', sender_id: ME, message_content: '再试一次' })
    const sending = makeMessage({ message_uuid: 's1', sender_id: ME, message_content: '发出去了' })
    const { onRetry } = renderList([failed, sending], {
      statusOf: (m) => (m.message_uuid === 'f1' ? 'failed' : m.message_uuid === 's1' ? 'sending' : undefined),
    })
    const retry = screen.getByTestId('retry-send')
    expect(retry).toHaveTextContent('重试')
    fireEvent.click(retry)
    expect(onRetry).toHaveBeenCalledWith(failed)
    expect(screen.queryByText('发送中')).not.toBeNull()
  })

  it('没有消息时显示空态', () => {
    renderList([])
    expect(screen.getByTestId('empty-messages')).toHaveTextContent('chat.window.noMessage')
  })
})

describe('MessageList 滚动与新消息', () => {

  it('打开时滚到底；上翻后来了一条对方消息 → 出现「N 条新消息」按钮，点击后滚回底部并消失', () => {
    const first = makeMessage({ message_uuid: 'm1', sender_id: 'bob', message_content: '早' })
    const { container, rerender } = renderList([first])
    const metrics = installScrollMetrics(container)
    // 布局 effect 已经写过 scrollTop（那时还没有尺寸），再手动触发一次贴底
    metrics.scrollTo(1500)

    // 用户往上翻
    metrics.scrollTo(200)
    expect(screen.queryByTestId('new-messages-button')).toBeNull()

    const m2 = makeMessage({ message_uuid: 'm2', sender_id: 'bob', message_content: '在吗' })
    rerenderHig(rerender, [first, m2])
    expect(screen.getByTestId('new-messages-button')).toHaveAttribute('aria-label', 'chat.window.newMessagesBelow:n=1')

    rerenderHig(rerender, [first, m2, makeMessage({ message_uuid: 'm3', sender_id: 'bob', message_content: '还在吗' })])
    expect(screen.getByTestId('new-messages-button')).toHaveAttribute('aria-label', 'chat.window.newMessagesBelow:n=2')

    fireEvent.click(screen.getByTestId('new-messages-button'))
    expect(metrics.calls).toHaveLength(1)
    expect(metrics.calls[0]).toMatchObject({ behavior: 'smooth' })
    expect(screen.queryByTestId('new-messages-button')).toBeNull()
  })

  it('上翻时自己发了消息 → 直接跟到底，不显示角标', () => {
    const first = makeMessage({ message_uuid: 'm1', sender_id: 'bob', message_content: '早' })
    const { container, rerender } = renderList([first])
    const metrics = installScrollMetrics(container)
    metrics.scrollTo(1500)
    metrics.scrollTo(200)

    rerenderHig(rerender, [first, makeMessage({ message_uuid: 'm2', sender_id: ME, message_content: '我在' })])
    expect(screen.queryByTestId('new-messages-button')).toBeNull()
    expect(container.scrollTop).toBe(2000)
  })

  it('贴着底部时来新消息 → 直接跟随，不累计角标', () => {
    const first = makeMessage({ message_uuid: 'm1', sender_id: 'bob', message_content: '早' })
    const { container, rerender } = renderList([first])
    const metrics = installScrollMetrics(container)
    metrics.scrollTo(1500)

    rerenderHig(rerender, [first, makeMessage({ message_uuid: 'm2', sender_id: 'bob', message_content: '在吗' })])
    expect(screen.queryByTestId('new-messages-button')).toBeNull()
    expect(container.scrollTop).toBe(2000)
  })

  it('滚到顶部时触发加载更早的消息，prepend 后按锚点保持视口', () => {
    const onLoadMore = vi.fn()
    const m2 = makeMessage({ message_uuid: 'm2', sender_id: 'bob', message_content: '第二条' })
    const m3 = makeMessage({ message_uuid: 'm3', sender_id: 'bob', message_content: '第三条' })
    const { container, rerender } = renderList([m2, m3], { hasMore: true, onLoadMore })
    const metrics = installScrollMetrics(container, { scrollHeight: 1000, clientHeight: 500 })
    metrics.scrollTo(500)
    metrics.scrollTo(0)
    expect(onLoadMore).toHaveBeenCalledTimes(1)

    // 更早的一页插到前面，内容变高：scrollTop 应该补偿成 2000 - 1000 + 0
    metrics.values.scrollHeight = 2000
    const m1 = makeMessage({ message_uuid: 'm1', sender_id: 'bob', message_content: '第一条' })
    rerenderHig(rerender, [m1, m2, m3])
    expect(container.scrollTop).toBe(1000)
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('切换会话时重置滚动状态并滚到底', () => {
    const first = makeMessage({ message_uuid: 'm1', sender_id: 'bob', message_content: '早' })
    const { container, rerender } = renderList([first])
    const metrics = installScrollMetrics(container)
    metrics.scrollTo(1500)
    metrics.scrollTo(200)
    rerenderHig(rerender, [first, makeMessage({ message_uuid: 'm2', sender_id: 'bob' })])
    expect(screen.getByTestId('new-messages-button')).toBeInTheDocument()

    const other = makeMessage({ message_uuid: 'x1', sender_id: 'carol', message_content: '另一个会话' })
    rerenderHig(rerender, [other], { conversationKey: 'friend-carol' })
    expect(screen.queryByTestId('new-messages-button')).toBeNull()
    expect(container.scrollTop).toBe(2000)
  })

  it('橡皮筋把 scrollTop 拉成负数也算到顶，触发加载更早的消息', () => {
    const onLoadMore = vi.fn()
    const { container } = renderList([makeMessage({ message_uuid: 'm1' })], { hasMore: true, onLoadMore })
    installScrollMetrics(container)
    Object.defineProperty(container, 'scrollTop', { value: -24, configurable: true, writable: true })
    fireEvent.scroll(container)
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('视频 loadedmetadata 把内容撑高时，贴底的话补一次跟随；上翻中则不动', () => {
    const { container } = renderList([makeMessage({ message_uuid: 'm1' })])
    const metrics = installScrollMetrics(container)
    metrics.scrollTo(1500)
    metrics.values.scrollHeight = 2400
    fireEvent(container, new Event('loadedmetadata'))
    expect(container.scrollTop).toBe(2400)

    // 用户往上翻后，视频加载完不该把视口拽回底部
    metrics.scrollTo(300)
    metrics.values.scrollHeight = 3000
    fireEvent(container, new Event('loadedmetadata'))
    expect(container.scrollTop).toBe(300)
  })

  it('首屏加载失败时显示内联的重试，而不是空态；点重试调用 onRetryLoad', () => {
    const onRetryLoad = vi.fn()
    const { rerender } = renderList([], { error: 'boom' })
    expect(screen.queryByTestId('empty-messages')).not.toBeInTheDocument()
    const errorPane = screen.getByTestId('messages-error')
    expect(errorPane).toHaveTextContent('shell.list.loadFailed')
    expect(errorPane).toHaveTextContent('boom')

    rerenderHig(rerender, [], { error: 'boom', onRetryLoad })
    fireEvent.click(screen.getByRole('button', { name: 'shell.list.retry' }))
    expect(onRetryLoad).toHaveBeenCalledTimes(1)
  })
})

/** 用同一层 .hig 根 + HigPortalProvider 包裹重渲染，保持和初次渲染一致的上下文 */
function rerenderHig(rerender: (ui: React.ReactElement) => void, messages: ReturnType<typeof makeMessage>[], extra: Partial<Parameters<typeof MessageList>[0]> = {}) {
  const noop = () => {}
  rerender(
    <div className="hig" data-theme="light">
      <HigPortalProvider>
    <MessageList
      messages={messages}
      currentUserId={ME}
      conversationType="friend"
      conversationKey="friend-bob"
      loading={false}
      hasMore={false}
      loadingMore={false}
      statusOf={() => undefined}
      onRetry={noop}
      onDownload={noop}
      onLoadMore={noop}
      {...extra}
    />
      </HigPortalProvider>
    </div>,
  )
}
