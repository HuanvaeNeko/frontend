import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { usePathname } from '@/lib/navigation'
import { aiChatApi } from '@/features/ai/api/aiChat'
import { useApiConfigStore } from '@/store/apiConfig'
import { useWSStore } from '@/store/wsStore'
import AiChatPage from '../AiChatPage'
import { AI_SESSIONS_STORAGE_KEY, useAiSessionsStore } from '../sessions'

/**
 * /app/ai：本地会话列表 + 发送/读取。后端 API 被 mock（`aiChatApi.send`），不流式。
 */

vi.mock('@/features/ai/api/aiChat', () => ({
  aiChatApi: { send: vi.fn() },
}))

function PathProbe() {
  return <span data-testid="path">{usePathname()}</span>
}

const renderAi = () => {
  const router = createMemoryRouter(
    [
      {
        path: '/app/ai-chat',
        element: (
          <>
            <PathProbe />
            <AiChatPage />
          </>
        ),
      },
    ],
    { initialEntries: ['/app/ai-chat'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const send = vi.mocked(aiChatApi.send)

beforeEach(() => {
  localStorage.clear()
  useAiSessionsStore.setState({ sessions: [], activeId: null })
  useApiConfigStore.getState().resetToDefault()
  useWSStore.setState({ connected: false })
  send.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AiChatPage', () => {
  it('首次打开自动建一个空会话并显示开场白与推荐问题', async () => {
    renderAi()

    expect(await screen.findByText('您好！我是 AI 助手。有什么可以帮助您的吗？')).toBeInTheDocument()
    expect(screen.getAllByTestId('ai-session-item')).toHaveLength(1)
    expect(screen.getByTestId('ai-session-item')).toHaveTextContent('新对话')
    expect(screen.getByTestId('ai-new-session')).toHaveTextContent('新对话')
    expect(within(screen.getByTestId('ai-quick-prompts')).getAllByRole('button')).toHaveLength(4)
  })

  it('发送后把用户消息与 AI 回复都写进当前会话，并把 conversation_id 记下来', async () => {
    send.mockResolvedValueOnce({ conversation_id: 'conv-1', reply: '你好！很高兴见到你。', tool_calls_used: [] })
    renderAi()

    fireEvent.change(screen.getByTestId('ai-composer'), { target: { value: '你好' } })
    await fireEvent.click(screen.getByTestId('ai-send'))

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(send.mock.calls[0]?.[0]).toBe('你好')
    expect(send.mock.calls[0]?.[1]).toBeNull()
    expect(await screen.findByText('你好！很高兴见到你。')).toBeInTheDocument()
    expect(screen.getAllByTestId('ai-message').find((el) => el.dataset.role === 'user')).toHaveTextContent('你好')
    expect(screen.getAllByTestId('ai-message').find((el) => el.dataset.role === 'user')?.querySelector('.hig-bubble')).toHaveAttribute('data-own', 'true')

    const state = useAiSessionsStore.getState()
    expect(state.sessions[0]?.conversationId).toBe('conv-1')
    expect(state.sessions[0]?.title).toBe('你好')
    expect(state.sessions[0]?.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('输入框里 Enter 发送、Shift+Enter 换行', async () => {
    send.mockResolvedValue({ conversation_id: 'conv-1', reply: 'ok', tool_calls_used: [] })
    renderAi()
    const composer = await screen.findByTestId('ai-composer')

    fireEvent.change(composer, { target: { value: '第一行' } })
    fireEvent.keyDown(composer, { key: 'Enter', shiftKey: true })
    expect(send).not.toHaveBeenCalled()
    expect(screen.getByTestId('ai-composer')).toHaveValue('第一行')

    fireEvent.keyDown(composer, { key: 'Enter' })
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(send.mock.calls[0]?.[0]).toBe('第一行')
    expect(screen.getByTestId('ai-composer')).toHaveValue('')
  })

  it('请求进行中显示思考状态与停止按钮，停止后中止请求', async () => {
    send.mockImplementation((_message, _conversationId, signal) => {
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          const err = new Error('aborted')
          err.name = 'AbortError'
          reject(err)
        })
      })
    })
    renderAi()
    await screen.findByText('您好！我是 AI 助手。有什么可以帮助您的吗？')

    fireEvent.change(screen.getByTestId('ai-composer'), { target: { value: '在吗' } })
    await fireEvent.click(screen.getByTestId('ai-send'))

    expect(await screen.findByTestId('ai-thinking')).toBeInTheDocument()
    expect(screen.queryByTestId('ai-send')).not.toBeInTheDocument()
    expect(screen.getByTestId('ai-composer')).toBeDisabled()

    await fireEvent.click(screen.getByTestId('ai-stop'))

    await waitFor(() => expect(screen.queryByTestId('ai-thinking')).not.toBeInTheDocument())
    expect(screen.getByTestId('ai-composer')).not.toBeDisabled()
    expect(screen.getByTestId('ai-send')).toBeInTheDocument()
    expect(await screen.findByText('请求已取消')).toBeInTheDocument()
    expect(useAiSessionsStore.getState().sessions[0]?.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('第二条消息带上已有的 conversation_id', async () => {
    send.mockResolvedValue({ conversation_id: 'conv-1', reply: 'ok', tool_calls_used: [] })
    useAiSessionsStore.setState({ sessions: [{ id: 's1', title: '旧会话', conversationId: 'conv-1', messages: [], createdAt: 1, updatedAt: 1 }], activeId: 's1' })
    renderAi()

    fireEvent.change(screen.getByTestId('ai-composer'), { target: { value: '继续' } })
    await fireEvent.click(screen.getByTestId('ai-send'))

    await waitFor(() => expect(send).toHaveBeenCalledWith('继续', 'conv-1', expect.any(AbortSignal)))
  })

  it('请求失败时追加错误气泡并显示错误条', async () => {
    send.mockRejectedValueOnce(new Error('网络异常'))
    renderAi()

    fireEvent.change(screen.getByTestId('ai-composer'), { target: { value: '在吗' } })
    await fireEvent.click(screen.getByTestId('ai-send'))

    expect(await screen.findByText('网络异常')).toBeInTheDocument()
    const bubbles = screen.getAllByTestId('ai-message')
    expect(bubbles[bubbles.length - 1]).toHaveTextContent('抱歉，发生了错误')
    expect(screen.queryByTestId('ai-thinking')).not.toBeInTheDocument()
    expect(screen.getByTestId('ai-composer')).not.toBeDisabled()
  })

  it('新建会话会切换激活会话；删除会话需确认，删除当前会话后回落到剩下的第一个', async () => {
    useAiSessionsStore.setState({
      sessions: [
        { id: 's1', title: '一', conversationId: null, messages: [], createdAt: 1, updatedAt: 1 },
        { id: 's2', title: '二', conversationId: null, messages: [], createdAt: 2, updatedAt: 2 },
      ],
      activeId: 's1',
    })
    renderAi()

    await fireEvent.click(screen.getByTestId('ai-new-session'))
    const created = useAiSessionsStore.getState().activeId
    expect(created).not.toBeNull()
    expect(useAiSessionsStore.getState().sessions.map((s) => s.id)).toEqual([created, 's1', 's2'])

    // 点删除先弹确认；取消则什么都不发生
    await fireEvent.click(screen.getAllByTestId('ai-session-delete')[0])
    const firstDialog = await screen.findByRole('alertdialog', { name: '删除这个会话？' })
    await fireEvent.click(within(firstDialog).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(useAiSessionsStore.getState().sessions.map((s) => s.id)).toEqual([created, 's1', 's2'])

    // 确认后新会话被删，激活会话回落到 s1；再删 s1（当前激活）回落到 s2
    await fireEvent.click(screen.getAllByTestId('ai-session-delete')[0])
    await fireEvent.click(within(await screen.findByRole('alertdialog', { name: '删除这个会话？' })).getByRole('button', { name: '删除会话' }))
    expect(useAiSessionsStore.getState().activeId).toBe('s1')
    await fireEvent.click(screen.getAllByTestId('ai-session-delete')[0])
    await fireEvent.click(within(await screen.findByRole('alertdialog', { name: '删除这个会话？' })).getByRole('button', { name: '删除会话' }))
    expect(useAiSessionsStore.getState().activeId).toBe('s2')
    expect(useAiSessionsStore.getState().sessions.map((s) => s.id)).toEqual(['s2'])
  })

  it('第一条消息之后推荐问题仍在输入条下方可用', async () => {
    send.mockResolvedValue({ conversation_id: 'conv-1', reply: 'ok', tool_calls_used: [] })
    renderAi()
    await screen.findByText('您好！我是 AI 助手。有什么可以帮助您的吗？')
    expect(screen.getByTestId('ai-quick-prompts').closest('.hig-ai-empty')).not.toBeNull()

    fireEvent.change(screen.getByTestId('ai-composer'), { target: { value: '你好' } })
    await fireEvent.click(screen.getByTestId('ai-send'))
    expect(await screen.findByText('ok')).toBeInTheDocument()

    expect(screen.getAllByTestId('ai-quick-prompts')).toHaveLength(1)
    const prompts = screen.getByTestId('ai-quick-prompts')
    expect(prompts.closest('.hig-ai-composer-wrap')).not.toBeNull()
    const buttons = within(prompts).getAllByRole('button')
    expect(buttons).toHaveLength(4)
    fireEvent.click(buttons[0])
    expect(screen.getByTestId('ai-composer')).toHaveValue('你好，请介绍一下自己')
  })

  it('标题旁的在线状态跟随 WS 连接状态', async () => {
    useWSStore.setState({ connected: false })
    renderAi()
    expect(await screen.findByText('离线')).toBeInTheDocument()

    act(() => {
      useWSStore.setState({ connected: true })
    })
    expect(screen.getByText('在线')).toBeInTheDocument()
    expect(screen.queryByText('离线')).not.toBeInTheDocument()
  })

  it('会话落盘到 localStorage（sessionScoped）', async () => {
    renderAi()

    await waitFor(() => expect(JSON.parse(localStorage.getItem(AI_SESSIONS_STORAGE_KEY) ?? '{}').state?.sessions).toHaveLength(1))
  })

  it('API 设置弹窗可以切到自定义 API', async () => {
    renderAi()

    await fireEvent.click(screen.getByRole('button', { name: '设置' }))
    const dialog = await screen.findByRole('dialog', { name: 'API 配置' })
    await fireEvent.click(within(dialog).getByRole('switch', { name: '使用自定义 API' }))

    await waitFor(() => expect(useApiConfigStore.getState().useCustomApi).toBe(true))
  })
})
