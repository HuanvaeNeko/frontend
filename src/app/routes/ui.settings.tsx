import { Navigate, Outlet, useParams } from 'react-router'
import { UI_DEFAULT_SETTINGS_SECTION, uiSettingsPath } from '@/features/hig/framework/routes'

// 作为父路由必须把子路由渲染出来；没带 section 时才补跳到默认分区。
export default function UiSettingsRoute() {
  const { section } = useParams()
  if (section) return <Outlet />
  return <Navigate to={uiSettingsPath(UI_DEFAULT_SETTINGS_SECTION)} replace />
}
