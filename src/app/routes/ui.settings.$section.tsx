import { type LoaderFunctionArgs, redirect, useParams } from 'react-router'
import SettingsPage from '@/features/hig/settings/SettingsPage'
import { UI_DEFAULT_SETTINGS_SECTION, uiSettingsPath, UiShell } from '@/features/hig/framework'
import { isSettingsSection } from '@/lib/routes'
import { useI18n } from '@/i18n/I18nProvider'

/** 不认识的分区名在服务端跳回默认分区（旧书签 /app/settings/ai 之类），同样不靠客户端 <Navigate>。 */
export function loader({ params }: LoaderFunctionArgs) {
  if (params.section && !isSettingsSection(params.section)) throw redirect(uiSettingsPath(UI_DEFAULT_SETTINGS_SECTION))
  return null
}

export default function UiSettingsSectionRoute() {
  const { section } = useParams()
  // 骨架顶上的页面标题：首帧（服务端渲染的启动骨架）里就有文字
  const { t } = useI18n()
  if (!section || !isSettingsSection(section)) return null
  return (
    <UiShell bootTitle={t('shell.nav.settings')}>
      <SettingsPage section={section} />
    </UiShell>
  )
}
