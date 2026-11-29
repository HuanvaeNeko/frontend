import { useEffect } from 'react'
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
import NotFoundView from '@/components/common/NotFoundView'
import ServiceWorkerUpdater from '@/components/common/ServiceWorkerUpdater'
import SoundProvider from '@/components/providers/SoundProvider'
import GlobalThreeBackdrop from '@/components/three/GlobalThreeBackdrop'
import { Toaster } from '@/components/ui/toaster'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { ThemeProvider } from '@/features/theme/ThemeProvider'
import { setNotificationSound, setSoundEnabled, setSoundVolume } from '@/hooks/useSound'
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
  // iOS 不认 SVG 主屏图标（且会把透明像素合成成黑色），所以用 180x180 的满铺 PNG
  { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
  { rel: 'canonical', href: `${APP_URL}/` },
  // 站点只有一种语言：此前 zh-CN / x-default 两条 alternate 都指向同一 URL，没有意义，已移除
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
  // 默认分享图用 1200x630 位图（SVG 在微信 / X / Discord / Telegram 里不会渲染）；首页路由会覆盖为同一张图
  { property: 'og:image', content: `${APP_URL}/og.png` },
  { property: 'og:image:type', content: 'image/png' },
  { property: 'og:image:width', content: '1200' },
  { property: 'og:image:height', content: '630' },
  { property: 'og:image:alt', content: 'Huanvae Chat — AI 聊天、群聊协作与视频会议' },
  { name: 'twitter:card', content: 'summary_large_image' },
  { name: 'twitter:title', content: APP_DEFAULT_TITLE },
  { name: 'twitter:description', content: APP_DESCRIPTION },
  { name: 'twitter:image', content: `${APP_URL}/og.png` },
]

/**
 * 同步设置到 DOM（原 providers.tsx 的 SettingsSync，逻辑逐行保持不变）。
 *
 * 导出仅为了给 `__tests__/settingsSync.test.tsx` 提供一个可以单独 render 的入口——
 * `Layout` 里还挂着 `I18nProvider` / `SoundProvider` / `ScrollRestoration` /
 * `Scripts` 等一整套要么需要真实 Router 数据上下文、要么与本测试无关的外壳，
 * 单独导出这一个组件不改变它自己的任何行为。
 */
export function SettingsSync() {
  const theme = useSettingsStore((s) => s.theme)
  const language = useSettingsStore((s) => s.language)
  const soundEnabled = useSettingsStore((s) => s.soundEnabled)
  const soundVolume = useSettingsStore((s) => s.soundVolume)
  const notificationSound = useSettingsStore((s) => s.notificationSound)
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
    setSoundEnabled(soundEnabled)
  }, [soundEnabled])

  useEffect(() => {
    setSoundVolume(soundVolume)
  }, [soundVolume])

  useEffect(() => {
    setNotificationSound(notificationSound)
  }, [notificationSound])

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
        <I18nProvider>
          <SoundProvider>
            <GlobalThreeBackdrop />
            <SettingsSync />
            <ThemeProvider />
            <div className="relative z-10 h-full">{children}</div>
            <Toaster />
            <ServiceWorkerUpdater />
          </SoundProvider>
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

export function ErrorBoundary() {
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundView />
  }
  console.error(error)
  return <NotFoundView />
}
