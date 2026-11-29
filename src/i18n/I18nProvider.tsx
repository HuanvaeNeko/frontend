'use client'

import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { DEFAULT_LOCALE, type AppLocale, normalizeLocale } from './messages'
import { setActiveLocale, translateIn } from './translate'

interface I18nContextValue {
  locale: AppLocale
  t: (key: string, params?: Record<string, string | number>) => string
}

// 不在 Provider 里（测试里单独渲染组件）时按默认语言查字典，而不是把 key 原样吐出来
const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  t: (key, params) => translateIn(DEFAULT_LOCALE, key, params),
})

/**
 * `initialLocale`：SSR 与首次客户端渲染用的语言（默认中文）。root 的 loader 按
 * `app-language` cookie 算出来传进来，服务端渲染的 HTML 就已经是用户选的语言，
 * 水合时两边一致，显式选了英文的用户不再看到中文→英文的整页闪替。
 *
 * 水合后仍然以 settingsStore（localStorage 持久化）为准：下面第一个 effect 会用
 * store 里的偏好重新算一次——和 cookie 一致时 setLocale 是同一个值，不会重渲染闪动；
 * 不一致（比如用户清了 localStorage、或者偏好是 auto）才会在挂载后切一次。
 */
export function I18nProvider({
  children,
  initialLocale = DEFAULT_LOCALE,
}: {
  children: React.ReactNode
  initialLocale?: AppLocale
}) {
  const language = useSettingsStore((s) => s.language)
  const [locale, setLocale] = useState<AppLocale>(initialLocale)

  useEffect(() => {
    const resolveLocale = (): AppLocale => {
      if (language !== 'auto') return normalizeLocale(language)
      return normalizeLocale(typeof navigator === 'undefined' ? DEFAULT_LOCALE : navigator.language)
    }

    setLocale(resolveLocale())

    if (language !== 'auto') return
    const handleLanguageChange = () => {
      setLocale(resolveLocale())
    }
    window.addEventListener('languagechange', handleLanguageChange)
    return () => window.removeEventListener('languagechange', handleLanguageChange)
  }, [language])

  // 组件外的 translate() 跟着同一个生效语言走
  useEffect(() => {
    setActiveLocale(locale)
  }, [locale])

  const value = useMemo<I18nContextValue>(() => ({
    locale,
    t: (key: string, params?: Record<string, string | number>) => translateIn(locale, key, params),
  }), [locale])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}
