import { useParams } from 'react-router'
import { ConversationListPane } from '@/features/hig/chat-list/ConversationListPane'
import { FriendDetailPage } from '@/features/hig/chat-list/FriendDetailPage'
import { UiShell } from '@/features/hig/framework'
import { useI18n } from '@/i18n/I18nProvider'

// /app/contacts/friends/:userId：好友资料（备注 / 拉黑 / 删除）。桌面端左侧照旧是会话列表栏，
// 和聊天页同一套壳（旧版 ProfileView 挂在 AppShell 下也是这样）。
export default function UiContactFriendRoute() {
  const { userId } = useParams()
  const { t } = useI18n()
  if (!userId) return null
  return (
    <UiShell list={<ConversationListPane selectedId={null} />} bootTitle={t('shell.nav.contacts')}>
      <FriendDetailPage userId={userId} />
    </UiShell>
  )
}
