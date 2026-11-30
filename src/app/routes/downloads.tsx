import type { LoaderFunctionArgs, MetaFunction } from 'react-router'
import DownloadsPage from '@/features/downloads/components/DownloadsPage'
import { mergeMeta } from '@/lib/meta'
import { detectPlatform } from '@/lib/releases/platform'
import { getLatestRelease } from '../../../server/releases'

export const meta: MetaFunction = ({ matches }) =>
  mergeMeta(matches, [
    { title: '下载 Huanvae Chat - Windows / macOS / Linux / Android' },
    { name: 'description', content: '下载 Windows、macOS、Linux 和 Android 客户端，或直接使用网页版。' },
  ])

/**
 * 版本数据在服务端拿（见 server/releases.ts），页面直出真实链接；平台按 UA 判定，所以这个 HTML
 * 不能进边缘缓存（同一份 HTML 会给所有人），Cloudflare 那条缓存规则只缓存首页。
 */
export const loader = async ({ request }: LoaderFunctionArgs) => ({
  release: await getLatestRelease(),
  platform: detectPlatform(request.headers.get('user-agent') ?? ''),
})

export default function Downloads() {
  return <DownloadsPage />
}
