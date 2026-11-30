import type { LoaderFunctionArgs } from 'react-router'
import { getLatestRelease } from '../../../../server/releases'

/**
 * `GET /api/releases/latest` —— 下载页在浏览器里点「重试」时用；首屏的数据走 /downloads 的 loader，不靠它。
 * 源站自己缓存 10 分钟，这里不让浏览器和 CF 再缓存，避免修完镜像要等很久才生效。
 */
export async function loader(_args: LoaderFunctionArgs): Promise<Response> {
  const release = await getLatestRelease()
  return Response.json(
    { success: true, code: 200, data: { release } },
    { headers: { 'cache-control': 'no-store' } },
  )
}
