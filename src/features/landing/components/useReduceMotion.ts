'use client'

import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { useMediaQuery } from './useMediaQuery'

/**
 * 当前是否「减少动态效果」：系统开了 prefers-reduced-motion，或界面里关了「界面动画」。
 * 和 LandingRoot 写 data-reduce-motion 用的是同一组信号，落地页各区块据此决定
 * 要不要做滚动编排、飞入、打字这类装饰性动画——减少动态效果时一律退成静态布局。
 */
export function useReduceMotion(): boolean {
  const animationsEnabled = useSettingsStore((state) => state.animationsEnabled)
  const systemReduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  return !animationsEnabled || systemReduceMotion
}
