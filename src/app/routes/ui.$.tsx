import { redirect } from 'react-router'
import type { LoaderFunctionArgs } from 'react-router'
import { ROUTES } from '@/lib/routes'

/**
 * 预览时代的 `/app/*` 已经转正成 `/app/*`：把旧地址永久重定向过去，别人收藏过的
 * 预览链接不至于 404。只做路径映射（`/app/ai-chat` 当年对应的是 `/app/ai-chat`），
 * 查询串原样带走，不做任何白名单——落点仍由 `/app/*` 自己的守卫把关。
 */
export function loader({ params, request }: LoaderFunctionArgs) {
  const rest = (params['*'] ?? '').replace(/^\/+|\/+$/g, '')
  const target = rest === '' ? ROUTES.app.chat : rest === 'ai' ? ROUTES.app.aiChat : `${ROUTES.webAppRoot}/${rest}`
  return redirect(`${target}${new URL(request.url).search}`, 308)
}
