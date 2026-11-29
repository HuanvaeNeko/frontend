import type { MetaFunction } from 'react-router'
import { Outlet } from 'react-router'
import { FeedbackProvider } from '@/components/providers/FeedbackProvider'
import { mergeMeta } from '@/lib/meta'

export const meta: MetaFunction = ({ matches }) =>
  mergeMeta(matches, [
    { name: 'robots', content: 'noindex, nofollow, noarchive' },
    { name: 'googlebot', content: 'noindex, nofollow, noimageindex' },
  ])

export default function AuthLayout() {
  // 登录表单播音效、注册表单弹 toast，所以这一层也要挂反馈层（以前挂在 root，
  // 为了首页体积搬到了各个需要的布局里）
  return (
    <FeedbackProvider>
      <Outlet />
    </FeedbackProvider>
  )
}
