import { Outlet, type LoaderFunctionArgs, redirect } from 'react-router'
import { UI_DEFAULT_SETTINGS_SECTION, uiSettingsPath } from '@/features/hig/framework/routes'
import { ROUTES } from '@/lib/routes'

/**
 * 没带分区名（/app/settings）时在服务端直接跳到默认分区。
 * 不用客户端 <Navigate>：首帧（服务端渲染）会是一张空页，水合后才跳。
 */
export function loader({ request }: LoaderFunctionArgs) {
  const { pathname } = new URL(request.url)
  if (pathname.replace(/\/+$/, '') === ROUTES.app.settings) throw redirect(uiSettingsPath(UI_DEFAULT_SETTINGS_SECTION))
  return null
}

// 作为父路由只负责把子路由渲染出来。
export default function UiSettingsRoute() {
  return <Outlet />
}
