'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { LazyMotion, domAnimation } from 'motion/react'
import { HigPortalProvider } from '@/features/hig/design'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { useIsDark } from './useIsDark'
import { useMediaQuery } from './useMediaQuery'
import './landing.css'

/**
 * 落地页自己的根：和 app 的 UiRoot 一样负责主题属性，但不带 SoundProvider / Toaster。
 *
 * - `.hig` 上挂 data-theme / data-reduce-motion / data-reduce-transparency，而且只在挂载之后挂：
 *   服务端不知道用户的主题（在 localStorage 里），SSR HTML 上不能有任何 data-theme，
 *   暗色靠已有的兜底选择器 `html.dark .hig:not([data-theme])`（themeInitScript 在首帧前就打了 html.dark）。
 * - 水合首帧也全部是「未挂载」状态，和服务端一致，不会水合报错。
 * - html/body 在全局样式里是 overflow:hidden + 100% 高，所以页面自己当一个滚动容器：
 *   <main id="top">，useScrollDrive / useDrawOnReveal / ConstellationCanvas 都按这个 id 找它。
 * - 壁纸是 fixed 铺满的底层，内容层相对它抬一级。
 */
export function LandingRoot({ children }: { children: ReactNode }) {
  const theme = useSettingsStore((state) => state.theme)
  const animationsEnabled = useSettingsStore((state) => state.animationsEnabled)
  const systemDark = useIsDark()
  const systemReduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const systemReduceTransparency = useMediaQuery('(prefers-reduced-transparency: reduce)')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const dark = theme === 'dark' || (theme === 'auto' && systemDark)
  const reduceMotion = !animationsEnabled || systemReduceMotion

  return (
    <div
      className="hig landing"
      data-theme={mounted ? (dark ? 'dark' : 'light') : undefined}
      data-reduce-motion={mounted && reduceMotion ? 'true' : undefined}
      data-reduce-transparency={mounted && systemReduceTransparency ? 'true' : undefined}
    >
      <HigPortalProvider>
        <LazyMotion features={domAnimation} strict>
          <div className="hig-wallpaper" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <main id="top" className="landing-scroller">
            {children}
          </main>
        </LazyMotion>
      </HigPortalProvider>
    </div>
  )
}
