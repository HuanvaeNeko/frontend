import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { i18nFactory } from './chatMocks'
import { makeMessage, renderHig } from './testUtils'

vi.mock('@/i18n/I18nProvider', () => i18nFactory())
// 图片 / 文件预签名地址：别真的去请求后端
vi.mock('@/api/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/storage')>()),
  storageApi: {
    uploadFile: vi.fn(),
    getPresignedUrl: vi.fn().mockResolvedValue('http://127.0.0.1:9000/presigned'),
    getFriendFilePresignedUrl: vi.fn().mockResolvedValue('http://127.0.0.1:9000/presigned'),
  },
}))

import { MessageBubble } from '../MessageBubble'

const ME = 'alice'

function renderBubble(overrides: Parameters<typeof makeMessage>[0] = {}, extra: Partial<Parameters<typeof MessageBubble>[0]> = {}) {
  const onDownload = vi.fn()
  const onCopy = vi.fn()
  const onRecall = vi.fn()
  const onDelete = vi.fn()
  const message = makeMessage({ sender_id: 'bob', ...overrides })
  renderHig(
    <MessageBubble
      message={message}
      isOwn={message.sender_id === ME}
      conversationType="friend"
      showSender
      onDownload={onDownload}
      onCopy={onCopy}
      onRecall={onRecall}
      onDelete={onDelete}
      {...extra}
    />,
  )
  return { message, onDownload, onCopy, onRecall, onDelete, bubble: screen.getByTestId('message-bubble') }
}

const menuNames = () => screen.getAllByRole('menuitem').map((item) => item.textContent)

describe('MessageBubble 上下文菜单', () => {
  it('系统消息是 role="note"，没有气泡也就没有菜单', () => {
    renderHig(
      <MessageBubble
        message={makeMessage({ message_type: 'system' as never, message_content: 'A 加入了群聊' })}
        isOwn={false}
        conversationType="group"
        showSender={false}
        onDownload={vi.fn()}
      />,
    )
    expect(screen.getByRole('note')).toHaveTextContent('A 加入了群聊')
    expect(screen.queryByTestId('message-bubble')).not.toBeInTheDocument()
  })

  it('对方的文本消息：只有复制 + 删除；复制把原文交给 onCopy', async () => {
    const { onCopy, onDelete, bubble } = renderBubble({ message_content: '在吗？' })
    expect(bubble).toHaveAttribute('tabindex', '0')
    fireEvent.contextMenu(bubble)
    expect(await screen.findByRole('menuitem', { name: 'chat.window.copy' })).toBeInTheDocument()
    expect(menuNames()).toEqual(['chat.window.copy', 'chat.window.delete'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'chat.window.copy' }))
    expect(onCopy).toHaveBeenCalledWith('在吗？')
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('文件 / 图片消息多了下载和预览；下载走 onDownload(message)', async () => {
    const { onDownload, message, bubble } = renderBubble({ message_type: 'image', message_content: 'cat.png', file_uuid: 'u-1' })
    fireEvent.contextMenu(bubble)
    await screen.findByRole('menuitem', { name: 'chat.window.preview' })
    expect(menuNames()).toEqual(['chat.window.download', 'chat.window.preview', 'chat.window.delete'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'chat.window.download' }))
    expect(onDownload).toHaveBeenCalledWith(message)
  })

  it('自己 2 分钟内的消息可以撤回：onRecall(message)', async () => {
    vi.setSystemTime(new Date('2026-11-30T09:01:30.000Z'))
    try {
      const own = renderBubble({ sender_id: ME, message_uuid: 'own-1' })
      fireEvent.contextMenu(own.bubble)
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.recall' }))
      expect(own.onRecall).toHaveBeenCalledWith(own.message)
    } finally {
      vi.useRealTimers()
    }
  })

  it('自己但超过 2 分钟的消息没有「撤回」', async () => {
    vi.setSystemTime(new Date('2026-11-30T09:03:30.000Z'))
    try {
      const late = renderBubble({ sender_id: ME, message_uuid: 'own-2', send_time: '2026-11-30T09:01:00.000Z' })
      fireEvent.contextMenu(late.bubble)
      await screen.findByRole('menuitem', { name: 'chat.window.delete' })
      expect(screen.queryByRole('menuitem', { name: 'chat.window.recall' })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('发送中 / 失败的本地临时消息不能撤回，但可以删除', async () => {
    vi.setSystemTime(new Date('2026-11-30T09:00:30.000Z'))
    try {
      const { onDelete, bubble } = renderBubble({ sender_id: ME, message_uuid: 'local-1', send_time: '2026-11-30T09:00:20.000Z' }, { status: 'sending' })
      fireEvent.contextMenu(bubble)
      await screen.findByRole('menuitem', { name: 'chat.window.delete' })
      expect(screen.queryByRole('menuitem', { name: 'chat.window.recall' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('menuitem', { name: 'chat.window.delete' }))
      expect(onDelete).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('删除项是危险样式且排在最后', async () => {
    const { bubble } = renderBubble({ message_content: 'bye' })
    fireEvent.contextMenu(bubble)
    const items = await screen.findAllByRole('menuitem')
    const deleteItem = items.at(-1)
    expect(deleteItem).toHaveAttribute('data-destructive', 'true')
    expect(deleteItem).toHaveTextContent('chat.window.delete')
  })
})

describe('MessageBubble 内容', () => {
  it('文本按 Markdown 渲染：链接新窗口打开、行内代码和代码块都有对应元素', async () => {
    const { bubble } = renderBubble({ message_content: '看 [官网](https://example.com)，用 `npm i`，然后\n\n```js\nconst a = 1\n```' })
    // 渲染器按需加载：水合后才开始 import，富文本要等一下才替换掉纯文本形态
    const link = await within(bubble).findByRole('link', { name: '官网' })
    expect(link).toHaveAttribute('href', 'https://example.com')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(bubble.querySelector('code')).not.toBeNull()
    const block = bubble.querySelector('pre code')
    expect(block).toHaveTextContent('const a = 1')
    expect(block).toHaveClass('language-js')
  })

  it('卡片消息：标题是 h3，markdown 节点渲染成富文本', async () => {
    const card = JSON.stringify({
      nodes: [
        { type: 'heading', text: '本周周报' },
        { type: 'markdown', text: '**重点** 看 [文档](https://doc.example)' },
        { type: 'text', text: '进度正常' },
      ],
    })
    const { bubble } = renderBubble({ message_type: 'card' as never, message_content: card })
    const title = within(bubble).getByRole('heading', { level: 3 })
    expect(title).toHaveTextContent('本周周报')
    expect(await within(bubble).findByRole('link', { name: '文档' })).toHaveAttribute('href', 'https://doc.example')
    expect(within(bubble).getByText('重点').tagName).toBe('STRONG')
  })
})
