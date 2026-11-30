'use client'

import { useEffect, useState } from 'react'
import { useAuthStore } from '@/features/auth/store/authStore'
import { ROUTES } from '@/lib/routes'

/**
 * 「打开网页版」真正指向哪里。
 *
 * SSR 和水合前一律指向登录页：auth store 是 localStorage 持久化的，服务端不知道登录态；
 * 而登录页自己会把已登录用户转去 /app/chat，所以默认值是安全的。
 * 只有 store 完成 rehydrate 且确实已登录，才把 href 换成 /app/chat——只换地址，不换文案和样式。
 */
export function useOpenAppHref(): string {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    if (useAuthStore.persist.hasHydrated()) {
      setHydrated(true)
      return
    }
    // onFinishHydration 返回的是取消订阅函数，直接交给 effect 做清理
    return useAuthStore.persist.onFinishHydration(() => setHydrated(true))
  }, [])

  return hydrated && isAuthenticated ? ROUTES.app.chat : ROUTES.auth.login
}
