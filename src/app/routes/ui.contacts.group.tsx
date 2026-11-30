import { useParams } from 'react-router'
import { ConversationListPane } from '@/features/hig/chat-list/ConversationListPane'
import { GroupManagePage } from '@/features/hig/chat-list/GroupManagePage'
import { UiShell } from '@/features/hig/framework'
import { useI18n } from '@/i18n/I18nProvider'

// /app/contacts/groups/:groupId：群管理（资料 / 入群策略 / 成员 / 公告 / 申请）。
export default function UiContactGroupRoute() {
  const { groupId } = useParams()
  const { t } = useI18n()
  if (!groupId) return null
  return (
    <UiShell list={<ConversationListPane selectedId={null} />} bootTitle={t('shell.nav.contacts')}>
      <GroupManagePage groupId={groupId} />
    </UiShell>
  )
}
