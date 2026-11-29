import { Navigate, useParams } from 'react-router'
import SettingsPage from '@/features/hig/settings/SettingsPage'
import { UI_DEFAULT_SETTINGS_SECTION, uiSettingsPath, UiShell } from '@/features/hig/framework'
import { isSettingsSection } from '@/lib/routes'

export default function UiSettingsSectionRoute() {
  const { section } = useParams()
  if (!section || !isSettingsSection(section)) {
    return <Navigate to={uiSettingsPath(UI_DEFAULT_SETTINGS_SECTION)} replace />
  }
  return (
    <UiShell>
      <SettingsPage section={section} />
    </UiShell>
  )
}
