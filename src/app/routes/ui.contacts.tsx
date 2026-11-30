import ContactsPage from '@/features/hig/chat-list/ContactsPage'
import { UiShell } from '@/features/hig/framework'
import { useI18n } from '@/i18n/I18nProvider'

export default function UiContactsRoute() {
  // 骨架顶上的页面标题：首帧（服务端渲染的启动骨架）里就有文字，一眼知道这是哪一页
  const { t } = useI18n()
  return (
    <UiShell bootTitle={t('shell.nav.contacts')}>
      <ContactsPage />
    </UiShell>
  )
}
