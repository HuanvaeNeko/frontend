import { LazyMotion, domAnimation } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import SimpleLoading from '@/components/common/SimpleLoading'
import SoundProvider from '@/components/providers/SoundProvider'
import { HigPortalProvider, Toaster } from '../design'
import { useSettingsStore } from '@/features/settings/store/settingsStore'

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const mql = window.matchMedia(query)
    const update = () => setMatches(mql.matches)
    update()
    mql.addEventListener('change', update)
    return () => mql.removeEventListener('change', update)
  }, [query])
  return matches
}

/**
 * `/ui/*` 的根：设计令牌（.hig + data-theme）、壁纸、LazyMotion、通知、音效、弹层挂载点。
 *
 * 只在客户端渲染：位移图、backdrop-filter 这些本来就是客户端的事，而且预览版是登录之后
 * 才看的东西。首帧先放一个和现网一致的加载占位，等挂载后再换上界面。
 *
 * 主题：设置里的 auto 跟着系统走。减弱透明度（Safari 的 prefers-reduced-transparency）
 * 和设置里关掉的「界面动画」都会落到 data 属性上，CSS 据此换成实底 / 关掉动效。
 */
export function UiRoot({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const theme = useSettingsStore((s) => s.theme)
  const animationsEnabled = useSettingsStore((s) => s.animationsEnabled)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const reduceTransparency = useMediaQuery('(prefers-reduced-transparency: reduce)')
  const systemReduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

  if (!mounted) {
    return (
      <div data-ui-root="pending" className="flex h-[100dvh] items-center justify-center bg-background text-foreground">
        <SimpleLoading />
      </div>
    )
  }

  const dark = theme === 'dark' || (theme === 'auto' && systemDark)
  return (
    <div
      className="hig"
      data-theme={dark ? 'dark' : 'light'}
      data-reduce-motion={!animationsEnabled || systemReduceMotion ? 'true' : undefined}
      data-reduce-transparency={reduceTransparency ? 'true' : undefined}
      style={{ height: '100dvh' }}
    >
      <HigPortalProvider>
        <LazyMotion features={domAnimation} strict>
          <SoundProvider>
            <div className="hig-wallpaper" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
            {children}
            <Toaster />
          </SoundProvider>
        </LazyMotion>
      </HigPortalProvider>
    </div>
  )
}
