import { useEffect, type ReactNode } from 'react'
import { useShellFold } from '@/components/shell/useShellFold'
import { useRouteConversation } from '@/features/chat/hooks/useRouteConversation'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ChatWindowPane } from '../chat-window/ChatWindowPane'
import { ConversationListPane } from '../chat-list/ConversationListPane'
import { UI_ROUTES } from '../framework/routes'
import { UiEmptyPane, UiPaneLoading, UiShell } from '../framework'

/**
 * `/ui/chat` 与 `/ui/chat/:conversationId` 共用这一页，断点规则和现网的 AppShell 一致：
 * ≥1024 三栏（导航 + 列表 + 会话）；更窄的视口列表和会话二选一——没选会话看列表，
 * 选了看会话。选中态的唯一真值仍然是 URL（`useRouteConversation`）。
 */
export default function ChatPage({ conversationId }: { conversationId?: string }) {
  const fold = useShellFold()
  const status = useRouteConversation(conversationId)
  const router = useRouter()
  const { t } = useI18n()

  useEffect(() => {
    if (status === 'missing') router.replace(UI_ROUTES.chat)
  }, [status, router])

  const list = <ConversationListPane selectedId={conversationId ?? null} />
  let content: ReactNode
  if (status === 'ready') content = <ChatWindowPane />
  else if (status === 'loading') content = <UiPaneLoading />
  else content = <UiEmptyPane title={t('shell.empty.chat')} />

  if (fold === 'desktop') return <UiShell list={list}>{content}</UiShell>
  return <UiShell>{conversationId ? content : list}</UiShell>
}
