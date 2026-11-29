import SoundProvider from './SoundProvider'
import { Toaster } from '@/components/ui/toaster'

/**
 * 登录页 / 注册页（auth-layout）与登录后受保护区域（protected-layout）共用的反馈层：
 * 音效同步 + toast 容器。
 *
 * 为什么不挂在 root（2026-11 首页体积治理）：
 * - sonner（`dist-*.js`，34 KB）和 `@/hooks/useSound`（音效库 + 整份 i18n 词典）
 *   以前经由 root.tsx 的静态 import 进了首页的 modulepreload，而落地页、下载页、
 *   离线页既不出声也不弹 toast；
 * - `toast()` / `useToast()` 本身是模块级 API，在哪里调用都行，但只有挂了
 *   `<Toaster/>` 的页面才真的渲染出来——所以凡是用到 toast 的路由都得在本组件
 *   之下：目前是 app-shell 的全部子路由、/app/oauth/authorize（经 protected-layout）
 *   以及 /app/login、/app/register（经 auth-layout）。/app/video-meeting 不在
 *   守卫后面、也不用 toast / 音效，故不在覆盖范围内。
 */
export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  return (
    <SoundProvider>
      {children}
      <Toaster />
    </SoundProvider>
  )
}

export default FeedbackProvider
