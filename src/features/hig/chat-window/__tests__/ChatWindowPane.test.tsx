// biome-ignore-all assist/source/organizeImports: 下面的 vi.mock 工厂在模块 import 时立刻执行，chatMocks 必须先初始化，import 顺序不能按字母排
// chatMocks 要放在最前面：下面的 vi.mock 工厂会在应用模块 import 时立刻执行，得先初始化好
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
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
  deleteMessage: vi.fn(),
  recallMessage: vi.fn(),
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
    // 附件先出现在 chips 里，点发送才开始上传
    expect(spies.uploadFile).not.toHaveBeenCalled()
    expect(screen.getByTestId('composer-attachment-photo.png')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('send-button'))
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
    fireEvent.click(screen.getByTestId('send-button'))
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


  it('拖文件到窗口（输入栏区域）→ 覆盖层 → 松手后进入附件 chips，点发送才上传', async () => {
    spies.uploadFile.mockResolvedValue({ fileUrl: 'http://127.0.0.1:9000/files/abc-uuid', isInstant: false })
    spies.sendMessage.mockResolvedValue({ message_uuid: 'img-2', send_time: '2026-11-30T09:10:00.000Z', seq: 46 })
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    const window = await screen.findByTestId('chat-window')
    const file = new File(['bytes'], 'drop.png', { type: 'image/png' })
    fireEvent.dragEnter(screen.getByTestId('composer-bar'))
    expect(screen.getByTestId('file-drop-overlay')).toBeInTheDocument()
    fireEvent.dragOver(window)
    fireEvent.drop(window, { dataTransfer: { files: [file] } })
    expect(screen.queryByTestId('file-drop-overlay')).not.toBeInTheDocument()
    expect(screen.getByTestId('composer-attachment-drop.png')).toBeInTheDocument()
    expect(spies.uploadFile).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('send-button'))
    await waitFor(() => expect(spies.uploadFile).toHaveBeenCalledWith(file, 'friend_image', 'friend_messages', 'bob', expect.any(Function)))
    await waitFor(() => expect(screen.queryByTestId('composer-attachments')).not.toBeInTheDocument())
  })

  it('dragenter / dragleave 在子元素之间切换不会闪掉覆盖层，真正离开才消失', async () => {
    selectConversation(bob)
    renderHig(<ChatWindowPane />)
    const window = await screen.findByTestId('chat-window')
    fireEvent.dragEnter(window)
    fireEvent.dragEnter(screen.getByTestId('chat-header'))
    fireEvent.dragLeave(screen.getByTestId('chat-header'))
    expect(screen.getByTestId('file-drop-overlay')).toBeInTheDocument()
    fireEvent.dragLeave(window)
    expect(screen.queryByTestId('file-drop-overlay')).not.toBeInTheDocument()
  })

  describe('消息右键菜单', () => {
    const writeText = vi.fn(async (_text: string) => {})

    beforeEach(() => {
      writeText.mockReset()
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      spies.deleteMessage.mockResolvedValue({ success: true, message: 'ok' })
      spies.recallMessage.mockResolvedValue({ success: true, message: 'ok' })
    })

    /** 找到某条消息的气泡（上下文菜单的触发器） */
    async function openMenuOn(uuid: string) {
      const row = (await screen.findAllByTestId('message-row')).find((r) => r.getAttribute('data-message-uuid') === uuid)
      if (!row) throw new Error(`message row ${uuid} not found`)
      return within(row).getByTestId('message-bubble')
    }

    it('右键文本气泡：复制走剪贴板并提示；菜单里没有下载 / 预览', async () => {
      selectConversation(bob)
      renderHig(<ChatWindowPane />)
      fireEvent.contextMenu(await openMenuOn('h1'))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.copy' }))
      await waitFor(() => expect(writeText).toHaveBeenCalledWith('周末去爬山吗'))
      expect(spies.toastSuccess).toHaveBeenCalledWith('chat.window.copiedTitle', 'chat.window.copiedDesc')
      expect(screen.queryByRole('menuitem', { name: 'chat.window.download' })).not.toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: 'chat.window.preview' })).not.toBeInTheDocument()
    })

    it('长按（触屏）和 ContextMenu 键也能打开菜单', async () => {
      selectConversation(bob)
      renderHig(<ChatWindowPane />)
      fireEvent.pointerDown(await openMenuOn('h1'), { pointerType: 'touch' })
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.delete' }))
      // 走到确认框即说明菜单打开了
      expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'chat.window.cancel' }))
      fireEvent.keyDown(await openMenuOn('h1'), { key: 'ContextMenu' })
      expect(await screen.findByRole('menuitem', { name: 'chat.window.copy' })).toBeInTheDocument()
    })

    it('文件消息的「下载」：好友文件走 getFriendFilePresignedUrl(…, "download")', async () => {
      spies.getMessages.mockResolvedValue({
        messages: [makeMessage({ message_uuid: 'file-1', sender_id: 'bob', message_type: 'file', message_content: '报告.pdf', file_uuid: 'u-1' })],
        has_more: false,
      })
      spies.getFriendFilePresignedUrl.mockResolvedValue('http://127.0.0.1:9000/presigned')
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
      selectConversation(bob)
      renderHig(<ChatWindowPane />)
      fireEvent.contextMenu(await openMenuOn('file-1'))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.download' }))
      await waitFor(() => expect(spies.getFriendFilePresignedUrl).toHaveBeenCalledWith('u-1', 'download'))
      await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1))
      clickSpy.mockRestore()
    })

    it('撤回：只有自己 2 分钟内的消息有这一项；好友会话调 messagesApi.recallMessage 并把本地消息标成已撤回', async () => {
      const now = new Date('2026-11-30T09:03:00.000Z')
      vi.setSystemTime(now)
      try {
        selectConversation(bob)
        renderHig(<ChatWindowPane />)
        // 对方的消息：没有撤回
        fireEvent.contextMenu(await openMenuOn('h1'))
        expect(await screen.findByRole('menuitem', { name: 'chat.window.delete' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'chat.window.recall' })).not.toBeInTheDocument()
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })

        // 自己 2 分钟内的消息（09:01 → 09:03）
        fireEvent.contextMenu(await openMenuOn('h2'))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.recall' }))
        await waitFor(() => expect(spies.recallMessage).toHaveBeenCalledWith('h2'))
        await waitFor(() => expect(useChatStore.getState().messages.find((m) => m.message_uuid === 'h2')).toMatchObject({ is_recalled: true }))
        expect(spies.toastSuccess).toHaveBeenCalledWith('chat.window.successTitle', 'chat.window.messageRecalled')
        expect(screen.getAllByTestId('recalled-message').length).toBeGreaterThan(0)
      } finally {
        vi.useRealTimers()
      }
    })

    it('超过 2 分钟的自己的消息没有「撤回」', async () => {
      vi.setSystemTime(new Date('2026-11-30T09:04:00.000Z'))
      try {
        selectConversation(bob)
        renderHig(<ChatWindowPane />)
        fireEvent.contextMenu(await openMenuOn('h2'))
        expect(await screen.findByRole('menuitem', { name: 'chat.window.delete' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'chat.window.recall' })).not.toBeInTheDocument()
      } finally {
        vi.useRealTimers()
      }
    })

    it('群会话撤回调 groupMessagesApi.recallMessage', async () => {
      vi.setSystemTime(new Date('2026-11-30T09:00:30.000Z'))
      spies.getGroupMessages.mockResolvedValue({
        messages: [makeMessage({ message_uuid: 'g0', sender_id: ME, message_content: '我到了', send_time: '2026-11-30T09:00:10.000Z' })],
        has_more: false,
      })
      try {
        selectConversation(hiking)
        renderHig(<ChatWindowPane />)
        fireEvent.contextMenu(await openMenuOn('g0'))
        fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.recall' }))
        await waitFor(() => expect(spies.recallMessage).toHaveBeenCalledWith('g0'))
        await waitFor(() => expect(useChatStore.getState().messages.find((m) => m.message_uuid === 'g0')).toMatchObject({ is_recalled: true }))
      } finally {
        vi.useRealTimers()
      }
    })

    it('删除：先弹 alertdialog 确认，取消不调接口；确认后好友会话调 messagesApi.deleteMessage 并从列表移除', async () => {
      selectConversation(bob)
      renderHig(<ChatWindowPane />)
      fireEvent.contextMenu(await openMenuOn('h1'))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.delete' }))
      const dialog = await screen.findByRole('alertdialog')
      expect(dialog).toHaveTextContent('chat.window.confirmDeleteTitle')

      fireEvent.click(screen.getByRole('button', { name: 'chat.window.cancel' }))
      expect(screen.queryByText('周末去爬山吗')).toBeInTheDocument()
      expect(spies.deleteMessage).not.toHaveBeenCalled()

      fireEvent.contextMenu(await openMenuOn('h1'))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.delete' }))
      fireEvent.click(await screen.findByRole('button', { name: 'chat.window.confirmDeleteAction' }))
      await waitFor(() => expect(spies.deleteMessage).toHaveBeenCalledWith('h1'))
      await waitFor(() => expect(useChatStore.getState().messages.some((m) => m.message_uuid === 'h1')).toBe(false))
      expect(spies.toastSuccess).toHaveBeenCalledWith('chat.window.successTitle', 'chat.window.messageDeleted')
      await waitFor(() => expect(screen.queryByText('周末去爬山吗')).not.toBeInTheDocument())
    })

    it('群会话删除调 groupMessagesApi.deleteMessage；接口失败时提示且消息保留', async () => {
      selectConversation(hiking)
      renderHig(<ChatWindowPane />)
      fireEvent.contextMenu(await openMenuOn('g2'))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.delete' }))
      fireEvent.click(await screen.findByRole('button', { name: 'chat.window.confirmDeleteAction' }))
      await waitFor(() => expect(spies.deleteMessage).toHaveBeenCalledWith('g2'))
      await waitFor(() => expect(useChatStore.getState().messages.some((m) => m.message_uuid === 'g2')).toBe(false))

      spies.deleteMessage.mockRejectedValueOnce(new Error('nope'))
      fireEvent.contextMenu(await openMenuOn('g1'))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.delete' }))
      fireEvent.click(await screen.findByRole('button', { name: 'chat.window.confirmDeleteAction' }))
      await waitFor(() => expect(spies.toastError).toHaveBeenCalledWith('chat.window.deleteFailedTitle', 'nope'))
      expect(useChatStore.getState().messages.some((m) => m.message_uuid === 'g1')).toBe(true)
    })

    it('图片消息：alt 固定为「图片」；菜单「预览」打开灯箱，灯箱里有下载键', async () => {
      spies.getMessages.mockResolvedValue({
        messages: [makeMessage({ message_uuid: 'img-9', sender_id: 'bob', message_type: 'image', message_content: 'cat.png', file_url: 'http://127.0.0.1:9000/files/cat.png' })],
        has_more: false,
      })
      selectConversation(bob)
      renderHig(<ChatWindowPane />)
      // 加载占位也是 role=img，等真正的 <img alt="图片"> 出来
      await waitFor(() => {
        const img = screen.getAllByRole('img', { name: 'chat.window.image' }).find((el) => el.tagName === 'IMG')
        expect(img).toHaveAttribute('alt', 'chat.window.image')
      })
      fireEvent.contextMenu(await openMenuOn('img-9'))
      fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.preview' }))
      const lightbox = await screen.findByTestId('image-lightbox')
      expect(lightbox).toBeInTheDocument()
      expect(screen.getByTestId('image-lightbox-download')).toBeInTheDocument()
    })

    it('文本消息按 Markdown 渲染：链接可点、代码块保留', async () => {
      spies.getMessages.mockResolvedValue({
        messages: [makeMessage({ message_uuid: 'md-1', sender_id: 'bob', message_content: '看 [官网](https://example.com) 和\n\n```js\nconst a = 1\n```' })],
        has_more: false,
      })
      selectConversation(bob)
      renderHig(<ChatWindowPane />)
      const bubble = await openMenuOn('md-1')
      // 渲染器按需加载：水合后才开始 import，富文本要等一下才替换掉纯文本形态
      const link = await within(bubble).findByRole('link', { name: '官网' })
      expect(link).toHaveAttribute('href', 'https://example.com')
      expect(link).toHaveAttribute('target', '_blank')
      // highlight.js 会把代码拆成多个 span，按 <code class="language-js"> 整块断言
      const code = bubble.querySelector('pre code')
      expect(code).not.toBeNull()
      expect(code).toHaveTextContent('const a = 1')
      expect(code).toHaveClass('language-js')
    })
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
