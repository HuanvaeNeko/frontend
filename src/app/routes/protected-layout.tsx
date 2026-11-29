import type { MetaFunction } from 'react-router'
import { Outlet } from 'react-router'
import { FeedbackProvider } from '@/components/providers/FeedbackProvider'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import { mergeMeta } from '@/lib/meta'

export const meta: MetaFunction = ({ matches }) =>
  mergeMeta(matches, [
    { name: 'robots', content: 'noindex, nofollow, noarchive' },
    { name: 'googlebot', content: 'noindex, nofollow, noimageindex' },
  ])

export default function ProtectedLayout() {
  // 音效同步 + toast 容器挂在这一层而不是 app-shell：/app/oauth/authorize 也在
  // 这里之下、却不进壳。以前挂在 root，为了首页体积搬到了各个需要的布局里。
  return (
    <ProtectedRoute>
      <FeedbackProvider>
        <Outlet />
      </FeedbackProvider>
    </ProtectedRoute>
  )
}
