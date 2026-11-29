'use client'

import { useEffect, useState } from 'react'
import { useSettingsStore } from '@/features/settings/store/settingsStore'

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * 当前界面是不是深色。设置里选了 light / dark 就听设置；选 auto 跟随系统，
 * 并且系统切换时同步更新——画到 canvas 上的配色没法靠 CSS 的 dark: 变体，只能在 JS 里算。
 */
export function useIsDark(): boolean {
  const theme = useSettingsStore((state) => state.theme)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(media.matches)
    media.addEventListener('change', onChange)
    setSystemDark(media.matches)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return theme === 'dark' || (theme === 'auto' && systemDark)
}
