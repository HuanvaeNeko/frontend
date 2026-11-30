import { storageApi } from '@/api/storage'
import { useAuthStore } from '@/features/auth/store/authStore'
import { groupMessagesApi } from '@/features/chat/api/groupMessages'
import { messagesApi } from '@/features/chat/api/messages'
import { type Conversation, useChatStore } from '@/features/chat/store/chatStore'
import { useWSStore } from '@/store/wsStore'
import { useState } from 'react'
import { useShellFold } from '@/components/shell/useShellFold'
import { useI18n } from '@/i18n/I18nProvider'
import { UiEmptyPane } from '../framework/panes'
import { useUiToast } from '../framework/toast'
import { ChatComposer } from './ChatComposer'
import { ChatWindowHeader } from './ChatWindowHeader'
import { type ChatMessage, MAX_UPLOAD_BYTES, classifyUpload, resolveDownloadUrl, storageLocationFor } from './fileUtils'
import { type LocalMessageStatus, MessageList } from './MessageList'
import { useConversationMessages } from './useConversationMessages'

const EMPTY_MESSAGES: ChatMessage[] = []
const EMPTY_STATUS: Record<string, LocalMessageStatus> = {}

/** 输入栏（含上下留白）在桌面端大约占的高度：列表底部要留出同样的空间，最后一条消息才不会被玻璃栏盖住 */
const COMPOSER_INSET_DESKTOP = '70px'
/**
 * 手机端输入栏浮在底部：列表底部留出输入栏自身的 70px，再加上底部标签栏占的高度——后者由外壳写在
 * `--hig-tabbar-inset`（有标签栏 84px，会话页里标签栏收起时为 0），最后一条消息才不会被玻璃栏盖住。
 */
const COMPOSER_INSET_PHONE = 'calc(var(--hig-tabbar-inset, 84px) + 70px + env(safe-area-inset-bottom))'

/** 本地临时消息的 uuid 前缀：chatStore 没有每条消息的发送状态，用一张本地表按 uuid 记 */
const TEMP_PREFIX = 'local-'
let tempSeq = 0

function makeTempUuid(): string {
  tempSeq += 1
  return `${TEMP_PREFIX}${Date.now()}-${tempSeq}`
}

/**
 * 聊天窗口（Apple HIG 预览版）。不收 props：会话、消息、连接状态全部来自 chatStore / authStore，
 * 由外层 ChatPage 决定何时挂载。
 *
 * 布局：顶部工具栏（不透明，贴在窗面上）→ 消息列表铺满剩余高度 → 液态玻璃输入栏浮在列表底部；
 * 列表底部按输入栏高度留白，内容滚到玻璃栏下面会被 ScrollEdge 和玻璃一起虚化。
 *
 * 发送采用乐观更新：先把一条 `local-` 前缀的临时消息塞进列表并标 `sending`，接口回来后
 * 用服务端消息原地替换；失败则标 `failed`，气泡上给「重试」。文件 / 图片 / 视频走旧版
 * 同一条 `storageApi.uploadFile` → `sendMessage` 链路（含秒传分支），不做乐观占位。
 * 数据 / 逻辑层与 Fluent 版完全一致。
 */
export function ChatWindowPane({ provisional }: { provisional?: Conversation } = {}) {
  const { t } = useI18n()
  const toast = useUiToast()
  const fold = useShellFold()
  const selected = useChatStore((s) => s.selectedConversation)
  // 会话资料（名字、头像）还在路上时，先用 URL 解析出的临时会话：消息请求和好友 / 群列表并行。
  // 真会话到了 id / type 不变，convKey 不变，useConversationMessages 不会重发。
  const conversation = selected ?? provisional ?? null
  const metaPending = !selected && provisional != null
  // 真正的连接状态在 wsStore 里；chatStore.wsConnected 全仓没人写，永远是 false
  const wsConnected = useWSStore((s) => s.connected)
  const user = useAuthStore((s) => s.user)
  const currentUserId = user?.user_id ?? null
  const { messages: storeMessages, loading, loadingMore, hasMore, convKey, loadMore, reload } = useConversationMessages(conversation)
  const messages = conversation ? storeMessages : EMPTY_MESSAGES

  // 本地发送状态按会话 key 存：切会话时自动「清空」，不用额外的 effect
  const [statusState, setStatusState] = useState<{ key: string | null; map: Record<string, LocalMessageStatus> }>({ key: null, map: {} })
  const statusMap = conversation && statusState.key === convKey ? statusState.map : EMPTY_STATUS
  const [sendingText, setSendingText] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)

  const setStatus = (uuid: string, status: LocalMessageStatus | null) => {
    const key = convKey
    setStatusState((prev) => {
      const base = prev.key === key ? prev.map : {}
      if (status === null) {
        const { [uuid]: _removed, ...rest } = base
        return { key, map: rest }
      }
      return { key, map: { ...base, [uuid]: status } }
    })
  }

  const statusOf = (message: ChatMessage): LocalMessageStatus | undefined => statusMap[message.message_uuid]

  /** 用服务端返回的消息原地替换临时消息（WS 若已先把真消息塞进来，则只删临时那条） */
  const replaceTemp = (tempUuid: string, real: ChatMessage) => {
    const store = useChatStore.getState()
    const current = store.messages as ChatMessage[]
    const exists = current.some((m) => m.message_uuid === real.message_uuid)
    store.setMessages(current.flatMap((m) => (m.message_uuid === tempUuid ? (exists ? [] : [real]) : m)) as unknown as typeof current)
  }

  /** 真正调用发送接口；成功替换临时消息，失败标记 failed 并提示 */
  const deliver = async (tempUuid: string, content: string): Promise<boolean> => {
    if (!conversation) return false
    setStatus(tempUuid, 'sending')
    try {
      const response =
        conversation.type === 'friend'
          ? await messagesApi.sendMessage({ receiver_id: conversation.id, message_content: content, message_type: 'text' })
          : await groupMessagesApi.sendMessage({ group_id: conversation.id, message_content: content, message_type: 'text' })
      replaceTemp(tempUuid, {
        message_uuid: response.message_uuid,
        sender_id: currentUserId || '',
        receiver_id: conversation.id,
        message_content: content,
        message_type: 'text',
        file_uuid: null,
        file_url: null,
        file_size: null,
        file_hash: null,
        filename: null,
        content_type: null,
        image_width: null,
        image_height: null,
        seq: response.seq,
        send_time: response.send_time,
      })
      setStatus(tempUuid, null)
      useChatStore.getState().updateLastMessage(conversation.type, conversation.id, content, 'text', response.send_time)
      return true
    } catch (error) {
      console.error('Failed to send message:', error)
      setStatus(tempUuid, 'failed')
      toast.error(t('chat.window.sendFailedTitle'), error instanceof Error ? error.message : t('chat.window.sendFailedDesc'))
      return false
    }
  }

  /** 文本发送：先塞临时消息（乐观），再调接口。返回 true 表示输入框可以清空 */
  const handleSendText = async (content: string): Promise<boolean> => {
    if (!conversation || sendingText) return false
    const tempUuid = makeTempUuid()
    const now = new Date().toISOString()
    useChatStore.getState().addMessage({
      message_uuid: tempUuid,
      sender_id: currentUserId || '',
      receiver_id: conversation.id,
      message_content: content,
      message_type: 'text',
      file_uuid: null,
      file_url: null,
      file_size: null,
      file_hash: null,
      filename: null,
      content_type: null,
      image_width: null,
      image_height: null,
      seq: -1,
      send_time: now,
    })
    setStatus(tempUuid, 'sending')
    useChatStore.getState().updateLastMessage(conversation.type, conversation.id, content, 'text', now)
    setSendingText(true)
    try {
      await deliver(tempUuid, content)
      return true
    } finally {
      setSendingText(false)
    }
  }

  /** 失败重试：复用同一条临时消息 */
  const handleRetry = async (message: ChatMessage) => {
    if (sendingText) return
    setSendingText(true)
    try {
      await deliver(message.message_uuid, message.message_content)
    } finally {
      setSendingText(false)
    }
  }

  /** 文件 / 图片 / 视频：和旧 ChatWindow.handleSendFile 一模一样的链路，支持多选时逐个串行发送 */
  const handleSendFiles = async (files: File[]) => {
    if (!conversation || sendingText) return
    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error(t('chat.window.fileTooLargeTitle'), t('chat.window.fileTooLargeDesc'))
        continue
      }
      const { fileType, messageType } = classifyUpload(file, conversation.type)
      setUploadProgress(0)
      try {
        const uploadResult = await storageApi.uploadFile(file, fileType, storageLocationFor(conversation.type), conversation.id, (progress) => setUploadProgress(progress.percent))
        if (uploadResult.messageUuid) {
          // 秒传 / 后端代插消息：列表里没有这条，重新拉一遍
          await reload()
          useChatStore.getState().updateLastMessage(conversation.type, conversation.id, file.name, messageType, new Date().toISOString())
          toast.success(t('chat.window.sendSuccessTitle'), uploadResult.isInstant ? t('chat.window.fileInstantSuccess') : t('chat.window.fileSendSuccess'))
        } else {
          const fileUuid = uploadResult.fileUrl.split('/').pop() || ''
          const messageData = { message_content: file.name, message_type: messageType, file_uuid: fileUuid, file_size: file.size }
          const response =
            conversation.type === 'friend'
              ? await messagesApi.sendMessage({ receiver_id: conversation.id, ...messageData })
              : await groupMessagesApi.sendMessage({ group_id: conversation.id, ...messageData })
          useChatStore.getState().addMessage({
            message_uuid: response.message_uuid,
            sender_id: currentUserId || '',
            receiver_id: conversation.id,
            ...messageData,
            file_url: uploadResult.fileUrl,
            file_hash: null,
            filename: file.name,
            content_type: file.type,
            image_width: null,
            image_height: null,
            seq: response.seq,
            send_time: response.send_time,
          })
          useChatStore.getState().updateLastMessage(conversation.type, conversation.id, file.name, messageType, response.send_time)
          toast.success(t('chat.window.sendSuccessTitle'), t('chat.window.fileSendSuccess'))
        }
      } catch (error) {
        console.error('Failed to send file:', error)
        toast.error(t('chat.window.sendFailedTitle'), error instanceof Error ? error.message : t('chat.window.fileSendFailed'))
      } finally {
        setUploadProgress(null)
      }
    }
  }

  /** 下载：有 file_uuid 走预签名（好友文件走 friends_file 那个接口），否则直接用 file_url */
  const handleDownload = async (message: ChatMessage) => {
    try {
      const downloadUrl = await resolveDownloadUrl(message, conversation?.type ?? 'friend')
      if (!downloadUrl) throw new Error(t('chat.window.fileUnavailable'))
      const a = document.createElement('a')
      a.href = downloadUrl
      a.download = message.message_content || t('chat.window.downloadDefault')
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch (error) {
      toast.error(t('chat.window.downloadFailedTitle'), error instanceof Error ? error.message : t('chat.window.downloadFailedDesc'))
    }
  }

  if (!conversation) {
    return (
      <UiEmptyPane title={t('chat.window.selectConversation')}>
        {/* UiEmptyPane 的正文本身是 <p>，这里不能再套一层 <p>（React 会报嵌套） */}
        <span className="block hig-footnote hig-secondary">
          {t('chat.window.friend')} / {t('chat.window.group')}
        </span>
      </UiEmptyPane>
    )
  }

  const composerInset = fold === 'phone' ? COMPOSER_INSET_PHONE : COMPOSER_INSET_DESKTOP

  return (
    <section className="relative flex min-h-0 flex-1 flex-col" data-testid="chat-window" data-conversation={convKey}>
      <ChatWindowHeader conversation={conversation} pending={metaPending} />
      <MessageList
        messages={messages}
        currentUserId={currentUserId}
        conversationType={conversation.type}
        conversationKey={convKey ?? ''}
        loading={loading}
        hasMore={hasMore}
        loadingMore={loadingMore}
        bottomInset={composerInset}
        statusOf={statusOf}
        onRetry={(message) => void handleRetry(message)}
        onDownload={(message) => void handleDownload(message)}
        onLoadMore={() => void loadMore()}
        onSendFiles={(files) => void handleSendFiles(files)}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
        <ChatComposer
          wsConnected={wsConnected}
          sending={sendingText}
          uploadProgress={uploadProgress}
          onSendText={handleSendText}
          onSendFiles={(files) => void handleSendFiles(files)}
        />
      </div>
    </section>
  )
}
