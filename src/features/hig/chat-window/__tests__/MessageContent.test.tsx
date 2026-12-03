import { renderToString } from 'react-dom/server'
import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { i18nFactory } from './chatMocks'
import { makeMessage, renderHig } from './testUtils'

vi.mock('@/i18n/I18nProvider', () => i18nFactory())
vi.mock('@/api/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/storage')>()),
  storageApi: {
    uploadFile: vi.fn(),
    getPresignedUrl: vi.fn().mockResolvedValue('http://127.0.0.1:9000/presigned'),
    getFriendFilePresignedUrl: vi.fn().mockResolvedValue('http://127.0.0.1:9000/presigned'),
  },
}))

import { MessageContent } from '../MessageContent'

const MD = '看 [官网](https://example.com)，用 `npm i`，然后\n\n```js\nconst a = 1\n```'

function renderContent(overrides: Parameters<typeof makeMessage>[0]) {
  const message = makeMessage(overrides)
  const { container } = renderHig(<MessageContent message={message} isOwn={message.sender_id === 'alice'} conversationType="friend" onDownload={vi.fn()} />)
  return { message, container }
}

describe('MessageContent + 真实 Markdown 渲染器', () => {
  it('文本消息：有 Markdown 语法 → 水合后加载渲染器，渲染出链接 / 行内代码 / 代码块', async () => {
    renderContent({ message_content: MD })
    const link = await screen.findByRole('link', { name: '官网' })
    expect(link).toHaveAttribute('href', 'https://example.com')
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getByText('npm i').tagName).toBe('CODE')
    expect(document.querySelector('pre code')?.className).toContain('language-js')
    expect(document.querySelector('.hig-markdown')?.classList.contains('markdown-body')).toBe(true)
  })

  it('文本消息：纯文本 → 不加载渲染器，外壳类名和渲染器输出一致，换行靠 pre-wrap 保留', () => {
    const { container } = renderContent({ message_content: '周末去爬山吗\n三点地铁站 B 口集合' })
    const paragraph = container.querySelector('p')
    // textContent 原样保留换行（getByText / toHaveTextContent 会把空白折叠，所以直接比 textContent）
    expect(paragraph?.textContent).toBe('周末去爬山吗\n三点地铁站 B 口集合')
    const wrapper = paragraph?.parentElement as HTMLElement
    expect(wrapper.className).toContain('markdown-body prose prose-slate dark:prose-invert max-w-none hig-markdown')
    expect(wrapper.classList.contains('whitespace-pre-wrap')).toBe(true)
    expect(document.querySelector('code, a, pre')).toBeNull()
  })

  it('服务端渲染（水合前）：Markdown 原文按纯文本输出，不含任何富文本元素', () => {
    const html = renderToString(
      <MessageContent message={makeMessage({ message_content: MD })} isOwn={false} conversationType="friend" onDownload={vi.fn()} />,
    )
    expect(html).toContain('看 [官网](https://example.com)')
    expect(html).toContain('whitespace-pre-wrap')
    expect(html).not.toContain('href=')
    expect(html).not.toContain('<code')
    expect(html).not.toContain('<pre')
  })

  it('卡片消息：标题等服务端就能画；markdown 节点水合前是占位（不露原始语法），水合后是富文本', async () => {
    const card = JSON.stringify({
      nodes: [
        { type: 'heading', text: '本周周报' },
        { type: 'markdown', text: '**重点** 看 [文档](https://doc.example)' },
        { type: 'text', text: '进度正常' },
      ],
    })
    const ssr = renderToString(
      <MessageContent message={makeMessage({ message_type: 'card' as never, message_content: card })} isOwn={false} conversationType="friend" onDownload={vi.fn()} />,
    )
    expect(ssr).toContain('本周周报')
    expect(ssr).toContain('card-markdown-pending')
    expect(ssr).not.toContain('**重点**')
    expect(ssr).not.toContain('href=')

    renderContent({ message_type: 'card' as never, message_content: card })
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('本周周报')
    expect(screen.queryByText('**重点** 看 [文档](https://doc.example)')).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '文档' })).toHaveAttribute('href', 'https://doc.example')
    expect(screen.getByText('重点').tagName).toBe('STRONG')
    expect(screen.queryByTestId('card-markdown-pending')).not.toBeInTheDocument()
  })
})
