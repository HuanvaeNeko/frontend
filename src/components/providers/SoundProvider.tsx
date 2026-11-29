'use client'

import { useCallback, useEffect } from 'react'
import { warmupSound, setNotificationSound, setSoundEnabled, setSoundVolume } from '@/hooks/useSound'
import { useSettingsStore } from '@/features/settings/store/settingsStore'

/**
 * 全局音效提供者
 * 负责初始化音效系统并同步设置
 *
 * 挂在登录页 / 注册页（auth-layout）和登录后的受保护区域（protected-layout），
 * 不再挂在 root：落地页、下载页、离线页都不出声，而 `@/hooks/useSound` 会把
 * 音效库和整份 i18n 词典一起拉进首页的 modulepreload。
 *
 * settingsStore → SoundManager 这座桥的三条线（开关、音量、提示音）都在这里：
 * 用户在设置里选的提示音、开关、音量全靠下面三个 effect 才会真的传到播放层
 * （`src/app/__tests__/settingsSync.test.tsx` 曾经钉过这三条，现在由
 * `__tests__/soundProvider.test.tsx` 接着钉）。
 */
export default function SoundProvider({ children }: { children?: React.ReactNode }) {
  const soundEnabled = useSettingsStore((state) => state.soundEnabled)
  const soundVolume = useSettingsStore((state) => state.soundVolume)
  const notificationSound = useSettingsStore((state) => state.notificationSound)

  // 同步设置到音效管理器
  useEffect(() => {
    setSoundEnabled(soundEnabled)
  }, [soundEnabled])

  useEffect(() => {
    setSoundVolume(soundVolume)
  }, [soundVolume])

  useEffect(() => {
    setNotificationSound(notificationSound)
  }, [notificationSound])

  // 用户首次交互时预热音频上下文
  const handleFirstInteraction = useCallback(() => {
    warmupSound()
    // 移除事件监听器，只需要触发一次
    document.removeEventListener('click', handleFirstInteraction)
    document.removeEventListener('touchstart', handleFirstInteraction)
    document.removeEventListener('keydown', handleFirstInteraction)
  }, [])

  useEffect(() => {
    document.addEventListener('click', handleFirstInteraction, { once: true })
    document.addEventListener('touchstart', handleFirstInteraction, { once: true })
    document.addEventListener('keydown', handleFirstInteraction, { once: true })

    return () => {
      document.removeEventListener('click', handleFirstInteraction)
      document.removeEventListener('touchstart', handleFirstInteraction)
      document.removeEventListener('keydown', handleFirstInteraction)
    }
  }, [handleFirstInteraction])

  return <>{children}</>
}
