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
  useRouteLoaderData,
} from 'react-router'
import type { LinksFunction, LoaderFunctionArgs, MetaFunction } from 'react-router'
import ServiceWorkerUpdater from '@/components/common/ServiceWorkerUpdater'
import GlobalThreeBackdrop from '@/components/three/GlobalThreeBackdrop'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { ThemeProvider } from '@/features/theme/ThemeProvider'
import { DEFAULT_LOCALE, type AppLocale } from '@/i18n/messages'
import { APP_LANGUAGE_COOKIE, localeFromCookieHeader } from '@/i18n/serverLocale'
import { I18nProvider } from '@/i18n/I18nProvider'
import globalsHref from '@/styles/globals.css?url'
import { themeInitScript } from './themeInitScript'
import { sessionPrefetchScript } from '@/features/auth/api/sessionPrefetch'

/** `app-language` cookie 的属性与 `app-theme` 一致：一年、SameSite Lax、全站路径 */
const LANGUAGE_COOKIE_OPTIONS = { expires: 365, sameSite: 'Lax', path: '/' } as const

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
 * 根 loader：只做一件事——把 `app-language` cookie 解析成 SSR 用的语言。
 *
 * 为什么不协商 Accept-Language：首页 HTML 要在 Cloudflare 边缘按 URL 缓存，一个 URL
 * 一份缓存，按请求头协商出来的多语言变体会被缓存抹平；cookie 是用户在设置里显式选的
 * 偏好（SettingsSync 写入），对同一个用户稳定。没 cookie → 默认中文，与水合后的行为一致。
 */
export function loader({ request }: LoaderFunctionArgs): { locale: AppLocale } {
  return { locale: localeFromCookieHeader(request.headers.get('cookie')) }
}

/** 客户端导航时不重跑根 loader：语言只会在用户改设置时变，而那时 SettingsSync 已经写好 cookie，
 * 下一次整页加载（SSR）自然会读到新的；当前页面的语言由 I18nProvider 跟着 settingsStore 切 */
export function shouldRevalidate() {
  return false
}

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
      // auto 时 SSR 没法知道浏览器语言（不看 Accept-Language，首页 HTML 要按 URL 在边缘
      // 缓存），删掉 cookie 让下一次 SSR 回退默认中文，和以前一样由水合后的 navigator.language 决定
      Cookies.remove(APP_LANGUAGE_COOKIE, LANGUAGE_COOKIE_OPTIONS)
      document.documentElement.lang = navigator.language || 'zh-CN'
      return
    }
    // 显式选了语言：写 cookie，下一次整页加载的 SSR（根 loader）就按它渲染
    Cookies.set(APP_LANGUAGE_COOKIE, language, LANGUAGE_COOKIE_OPTIONS)
    document.documentElement.lang = language
  }, [language])

  return null
}

export function Layout({ children }: { children: React.ReactNode }) {
  // SSR 的语言来自根 loader（app-language cookie），<html lang> 与 I18nProvider 的首帧都用它；
  // 没有 loader 数据（测试里单独渲染）时按默认中文
  const rootData = useRouteLoaderData('root')
  const locale: AppLocale = rootData?.locale ?? DEFAULT_LOCALE
  return (
    <html lang={locale} className="h-full" suppressHydrationWarning>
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
        <I18nProvider initialLocale={locale}>
          <GlobalThreeBackdrop />
          <SettingsSync />
          <ThemeProvider />
          <div className="relative z-10 h-full">{children}</div>
          <ServiceWorkerUpdater />
        </I18nProvider>
        <ScrollRestoration />
        {/* 会话预取脚本：内容为模块内的静态字面量，不含任何用户输入。它和主题脚本一样必须在
            入口脚本之前执行——否则等 React 水合完再发这一问，外壳要多等一整个往返。 */}
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: 内容是上面导出的常量脚本，没有任何用户输入 */}
        <script dangerouslySetInnerHTML={{ __html: sessionPrefetchScript }} />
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

/**
 * NotFoundView 懒加载期间的占位。SSR / 无 JS 时它就是 404 页的全部内容，所以不能是空白：
 * 至少有一句看得懂的话和一个能点的回首页链接。样式只用 Tailwind 原子类，不引入任何 chunk。
 * 服务端和客户端首帧渲染的是同一个占位（lazy 那时都还没 resolve），水合不会不一致。
 */
function NotFoundFallback() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-gradient-to-br from-sky-50 via-white to-blue-50 px-6 text-center dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <p className="text-6xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">404</p>
      <p className="text-sm text-slate-500 dark:text-slate-400">页面不存在 / Page not found</p>
      <a href="/" className="text-sm font-medium text-[#4285f4] underline-offset-4 hover:underline">
        返回首页 / Back to home
      </a>
    </main>
  )
}

export function ErrorBoundary() {
  const error = useRouteError()
  if (!(isRouteErrorResponse(error) && error.status === 404)) console.error(error)
  return (
    <Suspense fallback={<NotFoundFallback />}>
      <NotFoundView />
    </Suspense>
  )
}
