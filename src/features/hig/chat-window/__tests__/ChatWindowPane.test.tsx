// chatMocks 要放在最前面：下面的 vi.mock 工厂会在应用模块 import 时立刻执行，得先初始化好
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messagesApiFactory, groupMessagesApiFactory, realtimeFactory, navigationFactory, toastFactory, i18nFactory } from './chatMocks'
import { makeMessage, renderHig } from './testUtils'
import type { Message } from '@/features/chat/api/messages'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useChatStore, type Conversation } from '@/features/chat/store/chatStore'
import { useWSStore } from '@/store/wsStore'

const spies = vi.hoisted(() => ({
  getMessages: vi.fn(),
  getGroupMessages: vi.fn(),
  sendMessage: vi.fn(),
  sendGroupMessage: vi.fn(),
  uploadFile: vi.fn(),
  getPresignedUrl: vi.fn(),
  getFriendFilePresignedUrl: vi.fn(),
  setActiveChat: vi.fn(),
  markConversationRead: vi.fn(),
  push: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}))
vi.mock('@/i18n/I18nProvider', () => i18nFactory())
vi.mock('@/lib/navigation', () => navigationFactory(spies))
vi.mock('@/features/hig/framework/toast', () => toastFactory(spies))
vi.mock('@/features/chat/hooks/useRealtimeMessages', () => realtimeFactory(spies))
vi.mock('@/features/chat/api/messages', () => messagesApiFactory(spies))
vi.mock('@/features/chat/api/groupMessages', () => groupMessagesApiFactory(spies))
vi.mock('@/features/chat/api/groups', () => ({ groupsApi: { getPublicGroupInfo: vi.fn().mockRejectedValue(new Error('not in test')) } }))
vi.mock('@/api/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/storage')>()),
  storageApi: { uploadFile: spies.uploadFile, getPresignedUrl: spies.getPresignedUrl, getFriendFilePresignedUrl: spies.getFriendFilePresignedUrl },
}))

import { ChatWindowPane } from '../ChatWindowPane'

const ME = 'alice'
const bob: Conversation = { id: 'bob', type: 'friend', name: 'Bob', avatar: undefined, unreadCount: 2 }
const hiking: Conversation = { id: 'g-hiking', type: 'group', name: '周末徒步', avatar: undefined, unreadCount: 0 }

const history: Message[] = [
  makeMessage({ message_uuid: 'h1', sender_id: 'bob', message_content: '周末去爬山吗', send_time: '2026-11-30T09:00:00.000Z' }),
  makeMessage({ message_uuid: 'h2', sender_id: ME, message_content: '去', send_time: '2026-11-30T09:01:00.000Z' }),
]

function selectConversation(conversation: Conversation | null) {
  act(() => {
    useChatStore.setState({ selectedConversation: conversation, messages: [] })
  })
}

describe('ChatWindowPane', () => {
  beforeEach(() => {
    for (const fn of Object.values(spies)) fn.mockReset()
    useAuthStore.setState({ user: { user_id: ME, nickname: 'Alice' } })
    useChatStore.setState({ selectedConversation: null, messages: [] })
    useWSStore.setState({ connected: true })
    spies.getMessages.mockResolvedValue({ messages: history, has_more: false })
    spies.getGroupMessages.mockResolvedValue({
      messages: [
        makeMessage({ message_uuid: 'g1', sender_id: 'carol', sender_nickname: 'Carol', message_content: '带水' }),
        makeMessage({ message_uuid: 'g2', sender_id: 'dave', sender_nickname: 'Dave', message_content: '带零食' }),
      ],
      has_more: false,
    })
  })

  it('没有选中会话时显示空态', () => {
    renderHig(<ChatWindowPane />)
    expect(screen.getByText('chat.window.selectConversation')).toBeInTheDocument()
    expect(screen.queryByTestId('chat-window')).toBeNull()
  })

  it('选中好友：标记活跃会话、拉历史消息、渲染头部和气泡；卸载时清掉活跃会话', async () => {
    selectConversation(bob)
    const { unmount } = renderHig(<ChatWindowPane />)
    expect(spies.setActiveChat).toHaveBeenCalledWith('friend', 'bob')
    expect(spies.getMessages).toHaveBeenCalledWith('bob', undefined, 50)
    expect(await screen.findByText('周末去爬山吗')).toBeInTheDocument()
    expect(screen.getByTestId('chat-header-name')).toHaveTextContent('Bob')
    expect(useChatStore.getState().messages).toHaveLength(2)

    unmount()
    expect(spies.setActiveChat).toHaveBeenLastCalledWith(null, null)
  })

  it('切换到群聊：重新标记活跃会话并走群消息接口', async () => {
    selectConversation(bob)
    const { unmount } = renderHig(<ChatWindowPane />)
    await screen.findByText('周末去爬山吗')
    unmount()
    spies.setActiveChat.mockClear()

    selectConversation(hiking)
    renderHig(<ChatWindowPane />)
    expect(spies.setActiveChat).toHaveBeenCalledWith('group', 'g-hiking')
    expect(spies.getGroupMessages).toHaveBeenCalledWith('g-hiking', undefined, 50)
    expect(await screen.findByText('Carol')).toBeInTheDocument()
    expect(screen.getByTestId('chat-header-name')).toHaveTextContent('周末徒步')
  })

  it('Enter 发送：先出现乐观气泡（发送中），接口回来后替换成服务端消息', async () => {
    let resolveSend: (value: { message_uuid: string; send_time: string; seq: number }) => void = () => {}
    spies.sendMessage.mockImplementation(() => new Promise((resolve) => (resolveSend = resolve)))
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    const input = await screen.findByTestId('composer-input')

    fireEvent.change(input, { target: { value: '你好' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(spies.sendMessage).toHaveBeenCalledWith({ receiver_id: 'bob', message_content: '你好', message_type: 'text' })
    // 乐观更新：接口还没回来，气泡已经带着「发送中」出现在列表里
    expect(await screen.findByText('发送中')).toBeInTheDocument()
    expect(useChatStore.getState().messages.at(-1)?.message_content).toBe('你好')
    expect(useChatStore.getState().messages.at(-1)?.message_uuid).toMatch(/^local-/)

    await act(async () => {
      resolveSend({ message_uuid: 'real-1', send_time: '2026-11-30T09:05:00.000Z', seq: 42 })
    })
    await waitFor(() => expect(useChatStore.getState().messages.at(-1)?.message_uuid).toBe('real-1'))
    expect(screen.queryByText('发送中')).toBeNull()
    expect(screen.getByText('你好')).toBeInTheDocument()
    expect(useChatStore.getState().messages).toHaveLength(3)
  })

  it('发送失败：气泡标「重试」，点重试再发一次', async () => {
    spies.sendMessage.mockRejectedValueOnce(new Error('boom'))
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    const input = await screen.findByTestId('composer-input')
    fireEvent.change(input, { target: { value: '会失败' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(await screen.findByTestId('retry-send')).toBeInTheDocument()
    expect(spies.toastError).toHaveBeenCalledWith('chat.window.sendFailedTitle', 'boom')

    spies.sendMessage.mockResolvedValueOnce({ message_uuid: 'real-2', send_time: '2026-11-30T09:06:00.000Z', seq: 43 })
    fireEvent.click(screen.getByTestId('retry-send'))
    await waitFor(() => expect(useChatStore.getState().messages.at(-1)?.message_uuid).toBe('real-2'))
    expect(spies.sendMessage).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId('retry-send')).toBeNull()
  })

  it('WS 先把真消息塞进来，接口再回来：只删临时消息，不重复', async () => {
    let resolveSend: (value: { message_uuid: string; send_time: string; seq: number }) => void = () => {}
    spies.sendMessage.mockImplementation(() => new Promise((resolve) => (resolveSend = resolve)))
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    const input = await screen.findByTestId('composer-input')
    fireEvent.change(input, { target: { value: '并发' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await screen.findByText('发送中')

    // 模拟 WS new_message
    act(() => {
      useChatStore.getState().addMessage(makeMessage({ message_uuid: 'ws-1', sender_id: ME, message_content: '并发' }))
    })
    await act(async () => {
      resolveSend({ message_uuid: 'ws-1', send_time: '2026-11-30T09:07:00.000Z', seq: 44 })
    })
    await waitFor(() => expect(useChatStore.getState().messages.filter((m) => m.message_content === '并发')).toHaveLength(1))
    expect(useChatStore.getState().messages.at(-1)?.message_uuid).toBe('ws-1')
  })

  it('发图片：走 uploadFile → sendMessage 链路，然后列表里出现图片消息', async () => {
    spies.uploadFile.mockResolvedValue({ fileUrl: 'http://127.0.0.1:9000/files/abc-uuid', isInstant: false })
    spies.sendMessage.mockResolvedValue({ message_uuid: 'img-1', send_time: '2026-11-30T09:08:00.000Z', seq: 45 })
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    await screen.findByTestId('composer-input')
    const file = new File(['bytes'], 'photo.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('attach-image-input'), { target: { files: [file] } })
    await waitFor(() => expect(spies.uploadFile).toHaveBeenCalledWith(file, 'friend_image', 'friend_messages', 'bob', expect.any(Function)))
    await waitFor(() => expect(spies.sendMessage).toHaveBeenCalledWith({ receiver_id: 'bob', message_content: 'photo.png', message_type: 'image', file_uuid: 'abc-uuid', file_size: 5 }))
    await waitFor(() => expect(useChatStore.getState().messages.at(-1)?.message_type).toBe('image'))
    expect(spies.toastSuccess).toHaveBeenCalled()
  })

  it('秒传：后端代插消息时重新拉列表', async () => {
    spies.uploadFile.mockResolvedValue({ fileUrl: 'http://127.0.0.1:9000/files/abc-uuid', isInstant: true, messageUuid: 'instant-1' })
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    await screen.findByTestId('composer-input')
    fireEvent.change(screen.getByTestId('attach-file-input'), { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } })
    await waitFor(() => expect(spies.getMessages).toHaveBeenCalledTimes(2))
    expect(spies.sendMessage).not.toHaveBeenCalled()
    expect(spies.toastSuccess).toHaveBeenCalledWith('chat.window.sendSuccessTitle', 'chat.window.fileInstantSuccess')
  })

  it('点文件消息的下载：好友文件走 getFriendFilePresignedUrl', async () => {
    spies.getMessages.mockResolvedValue({
      messages: [
        makeMessage({
          message_uuid: 'file-1',
          sender_id: 'bob',
          message_type: 'file',
          message_content: '报告.pdf',
          filename: '报告.pdf',
          file_size: 1024,
          file_uuid: 'u-1',
        }),
      ],
      has_more: false,
    })
    spies.getFriendFilePresignedUrl.mockResolvedValue('http://127.0.0.1:9000/presigned')
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    fireEvent.click(await screen.findByRole('button', { name: 'chat.window.download' }))
    await waitFor(() => expect(spies.getFriendFilePresignedUrl).toHaveBeenCalledWith('u-1', 'download'))
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1))
    clickSpy.mockRestore()
  })

  it('未连接 WS 时发送按钮禁用', async () => {
    useWSStore.setState({ connected: false })
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    const input = await screen.findByTestId('composer-input')
    fireEvent.change(input, { target: { value: '在吗' } })
    expect(screen.getByTestId('send-button')).toBeDisabled()
  })
})
