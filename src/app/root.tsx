import { lazy, Suspense, useEffect } from 'react'
import Cookies from 'js-cookie'
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useRouteError,
} from 'react-router'
import type { LinksFunction, MetaFunction } from 'react-router'
import ServiceWorkerUpdater from '@/components/common/ServiceWorkerUpdater'
import GlobalThreeBackdrop from '@/components/three/GlobalThreeBackdrop'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { ThemeProvider } from '@/features/theme/ThemeProvider'
import { I18nProvider } from '@/i18n/I18nProvider'
import globalsHref from '@/styles/globals.css?url'
import { themeInitScript } from './themeInitScript'

const APP_NAME = 'Huanvae Chat'
const APP_DEFAULT_TITLE = 'Huanvae Chat - AI聊天、群聊与视频会议'
const APP_DESCRIPTION = '智能通讯平台 - AI聊天、群组协作、视频会议，支持实时消息、文件共享、视频通话'
const APP_URL = 'https://huanvae.cn'

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: globalsHref },
  { rel: 'manifest', href: '/manifest.json' },
  { rel: 'icon', href: '/logo.svg' },
  { rel: 'apple-touch-icon', href: '/logo.svg' },
  { rel: 'canonical', href: `${APP_URL}/` },
  { rel: 'alternate', hrefLang: 'zh-CN', href: `${APP_URL}/` },
  { rel: 'alternate', hrefLang: 'x-default', href: `${APP_URL}/` },
]

export const meta: MetaFunction = () => [
  { title: APP_DEFAULT_TITLE },
  { name: 'application-name', content: APP_NAME },
  { name: 'description', content: APP_DESCRIPTION },
  {
    name: 'keywords',
    content:
      'Huanvae Chat,聊天,AI,AI聊天,即时通讯,视频会议,群聊,WebRTC,PWA,instant messaging,video meeting,team collaboration',
  },
  { name: 'author', content: 'Huanvae Team' },
  { name: 'creator', content: 'Huanvae' },
  { name: 'publisher', content: 'Huanvae' },
  { name: 'referrer', content: 'origin-when-cross-origin' },
  { name: 'format-detection', content: 'telephone=no' },
  { name: 'apple-mobile-web-app-capable', content: 'yes' },
  { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
  { name: 'apple-mobile-web-app-title', content: APP_NAME },
  { name: 'robots', content: 'index, follow' },
  {
    name: 'viewport',
    content: 'width=device-width, initial-scale=1, maximum-scale=5, user-scalable=yes, viewport-fit=cover',
  },
  { name: 'theme-color', content: '#4285f4' },
  { property: 'og:type', content: 'website' },
  { property: 'og:site_name', content: APP_NAME },
  { property: 'og:title', content: APP_DEFAULT_TITLE },
  { property: 'og:description', content: APP_DESCRIPTION },
  { property: 'og:url', content: APP_URL },
  { property: 'og:locale', content: 'zh_CN' },
  { property: 'og:image', content: `${APP_URL}/logo.svg` },
  { property: 'og:image:width', content: '512' },
  { property: 'og:image:height', content: '512' },
  { property: 'og:image:alt', content: APP_NAME },
  { name: 'twitter:card', content: 'summary_large_image' },
  { name: 'twitter:title', content: APP_DEFAULT_TITLE },
  { name: 'twitter:description', content: APP_DESCRIPTION },
  { name: 'twitter:image', content: `${APP_URL}/logo.svg` },
]

/**
 * 同步设置到 DOM（原 providers.tsx 的 SettingsSync，逻辑逐行保持不变）。
 *
 * 导出仅为了给 `__tests__/settingsSync.test.tsx` 提供一个可以单独 render 的入口——
 * `Layout` 里还挂着 `I18nProvider` / `ScrollRestoration` / `Scripts` 等一整套要么需要
 * 真实 Router 数据上下文、要么与本测试无关的外壳，单独导出这一个组件不改变它
 * 自己的任何行为。
 *
 * 音效那三条 settingsStore → SoundManager 的同步线不在这里：它们跟着
 * `SoundProvider` 搬到了 auth-layout / protected-layout（首页不出声，也不该为
 * 了同步音效把 `@/hooks/useSound` 拉进首页的 modulepreload）。
 */
export function SettingsSync() {
  const theme = useSettingsStore((s) => s.theme)
  const language = useSettingsStore((s) => s.language)
  const animationsEnabled = useSettingsStore((s) => s.animationsEnabled)

  useEffect(() => {
    const root = document.documentElement
    const setThemeCookie = (value: 'light' | 'dark') => {
      Cookies.set('app-theme', value, { expires: 365, sameSite: 'Lax', path: '/' })
      root.style.colorScheme = value
    }
    if (theme === 'auto') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      root.classList.toggle('dark', mediaQuery.matches)
      setThemeCookie(mediaQuery.matches ? 'dark' : 'light')
    } else {
      root.classList.toggle('dark', theme === 'dark')
      setThemeCookie(theme === 'dark' ? 'dark' : 'light')
    }
  }, [theme])

  useEffect(() => {
    if (theme !== 'auto') return
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => {
      const root = document.documentElement
      root.classList.toggle('dark', e.matches)
      Cookies.set('app-theme', e.matches ? 'dark' : 'light', { expires: 365, sameSite: 'Lax', path: '/' })
      root.style.colorScheme = e.matches ? 'dark' : 'light'
    }
    mediaQuery.addEventListener('change', handler)
    return () => mediaQuery.removeEventListener('change', handler)
  }, [theme])

  useEffect(() => {
    const root = document.documentElement
    if (animationsEnabled) {
      root.classList.remove('reduce-motion')
      root.style.setProperty('--animation-duration', '1')
    } else {
      root.classList.add('reduce-motion')
      root.style.setProperty('--animation-duration', '0')
    }
  }, [animationsEnabled])

  useEffect(() => {
    if (!language || language === 'auto') {
      document.documentElement.lang = navigator.language || 'zh-CN'
      return
    }
    document.documentElement.lang = language
  }, [language])

  return null
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className="h-full" suppressHydrationWarning>
      <head>
        {/* charset 必须是 head 的第一个标签：Next 以前会自动注入，RR 不会，
            漏掉会让整站中文在浏览器里变成乱码（已实测复现）。 */}
        <meta charSet="utf-8" />
        <Meta />
        <Links />
        {/* 主题防闪脚本：内容为本文件内的静态字面量，不含任何用户输入 */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="h-full">
        {/* 音效（SoundProvider）与 toast 容器（Toaster）不在这里：它们跟着需要它们的
            路由挂在 auth-layout / protected-layout（见 components/providers/FeedbackProvider），
            否则 sonner 和音效库会进首页的 modulepreload。 */}
        <I18nProvider>
          <GlobalThreeBackdrop />
          <SettingsSync />
          <ThemeProvider />
          <div className="relative z-10 h-full">{children}</div>
          <ServiceWorkerUpdater />
        </I18nProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function App() {
  // AR：启动时问一次 BFF「我登录了吗」，不只是等 ProtectedRoute 挂载才问——
  // 登录页（`LoginForm` 已登录时自动跳走）和落地页的 CTA（`HeroActions` /
  // `DownloadCenter`）也读 `isAuthenticated`，如果只有 `/app/*` 才会触发
  // restoreSession，这些不受 `ProtectedRoute` 保护的页面在整页加载后会一直
  // 读到刷新前的默认值。这里只在客户端挂载后跑一次（`useEffect` 不参与 SSR），
  // `App` 是根路由的元素、不随子路由切换重新挂载，因此只会真正触发一次；
  // `restoreSession` 内部做了单飞，与 `ProtectedRoute` 挂载时各自调用一次
  // 也只会真正发出一次 `/api/session`。
  useEffect(() => {
    void useAuthStore.getState().restoreSession()
  }, [])

  return <Outlet />
}

/**
 * 404 / 出错页只在出错时才渲染，但它静态 import 了 motion/react（138 KB）和 lucide
 * 图标；以前经由 root 的静态 import 进了每一个页面的 modulepreload（首页为它多下
 * ~150 KB）。改为真正出错时再加载：SSR 出错时先渲染空占位，客户端水合后再补上。
 */
const NotFoundView = lazy(() => import('@/components/common/NotFoundView'))

export function ErrorBoundary() {
  const error = useRouteError()
  if (!(isRouteErrorResponse(error) && error.status === 404)) console.error(error)
  return (
    <Suspense fallback={null}>
      <NotFoundView />
    </Suspense>
  )
}
