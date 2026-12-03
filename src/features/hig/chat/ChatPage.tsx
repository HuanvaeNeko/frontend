import { useEffect, useMemo, type ReactNode } from 'react'
import { useShellFold } from '@/components/shell/useShellFold'
import { useRouteConversation } from '@/features/chat/hooks/useRouteConversation'
import { parseConversationId } from '@/features/chat/lib/conversationId'
import type { Conversation } from '@/features/chat/store/chatStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ChatWindowPane } from '../chat-window/ChatWindowPane'
import { ConversationListPane } from '../chat-list/ConversationListPane'
import { useMarkdownPrewarm } from '../chat-window/LazyMarkdown'
import { UI_ROUTES } from '../framework/routes'
import { UiEmptyPane, UiPaneLoading, UiShell } from '../framework'

/**
 * 只凭 URL 拼出的临时会话：名字、头像要等好友 / 群列表回来才有，但消息接口只要 id。
 * 用它先把聊天窗挂起来，消息请求就和列表请求并行，而不是排在它后面。
 */
export function provisionalConversation(conversationId: string): Conversation | null {
  const parsed = parseConversationId(conversationId)
  if (!parsed) return null
  return parsed.kind === 'friend'
    ? { id: parsed.userId, type: 'friend', name: '', unreadCount: 0 }
    : { id: parsed.groupId, type: 'group', name: '', unreadCount: 0 }
}

/**
 * `/app/chat` 与 `/app/chat/:conversationId` 共用这一页，断点规则和现网的 AppShell 一致：
 * ≥768 三栏（导航 + 列表 + 会话；平板上列表栏窄一点），没选会话时会话栏是空态；
 * <768 列表和会话二选一——没选会话看列表，选了看会话。选中态的唯一真值仍然是 URL（`useRouteConversation`）。
 *
 * 加载顺序：资料还在路上（loading）时不再整栏转圈，而是先挂聊天窗 + 临时会话，
 * 消息骨架立刻画出来、消息请求立刻发出；等资料到了原地换成真会话，不多一次请求。
 */
export default function ChatPage({ conversationId }: { conversationId?: string }) {
  const fold = useShellFold()
  const status = useRouteConversation(conversationId)
  const router = useRouter()
  const { t } = useI18n()
  // Markdown 渲染器不在首屏包里：聊天页（列表或会话都行）水合后等空闲时后台预取一次，
  // 用户真正点开含 Markdown 的会话时基本无感。省流量模式不预取。
  useMarkdownPrewarm()

  useEffect(() => {
    if (status === 'missing') router.replace(UI_ROUTES.chat)
  }, [status, router])

  const provisional = useMemo(() => (conversationId ? provisionalConversation(conversationId) : null), [conversationId])
  const list = <ConversationListPane selectedId={conversationId ?? null} />
  const renderEmptyPane = () => (
    // UiEmptyPane 的正文本身是 <p>，这里不能再套一层 <p>（React 会报嵌套）
    <UiEmptyPane title={t('shell.empty.chat')}>
      <span className="block hig-footnote hig-secondary">
        {t('chat.window.friend')} / {t('chat.window.group')}
      </span>
    </UiEmptyPane>
  )
  let content: ReactNode
  // 资料到了也继续带着临时会话：useRouteConversation 切到真会话的那一帧会先把 store 清空再写入，
  // 没有 provisional 兜底的话 convKey 会闪一下 null，消息被清空再重拉一遍。
  if (status === 'ready') content = <ChatWindowPane provisional={provisional ?? undefined} />
  else if (status === 'loading' && provisional) content = <ChatWindowPane provisional={provisional} />
  else if (status === 'loading') content = <UiPaneLoading />
  else content = renderEmptyPane()

  // 骨架按这一页的真实结构画（带列表栏），窄屏下是列表还是会话也和真壳的断点规则一致。
  // 没选会话时内容栏加载前后都是那句空态提示，所以骨架里直接放真内容，不先画灰块。
  const shellProps = {
    skeletonList: true,
    bootKind: 'chat' as const,
    bootListTitle: t('shell.nav.chat'),
    bootMode: conversationId ? ('conversation' as const) : ('list' as const),
    bootConversationType: provisional?.type,
    bootContent: conversationId ? undefined : renderEmptyPane(),
  }
  // 平板（768–1023）和桌面一样三栏并排：宽度够放下列表 + 会话，不用像手机那样来回切。
  if (fold === 'desktop' || fold === 'tablet') return <UiShell list={list} {...shellProps}>{content}</UiShell>
  return <UiShell {...shellProps}>{conversationId ? content : list}</UiShell>
}
