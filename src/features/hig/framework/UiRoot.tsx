import { LazyMotion, domAnimation } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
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
 * `/app/*` 的根：设计令牌（.hig + data-theme）、壁纸、LazyMotion、通知、音效、弹层挂载点。
 *
 * 整棵树参与服务端渲染：`/ui` 的样式全是静态 class，没有需要客户端才算得出来的类名，
 * 所以首帧（FCP）画出来的就已经是界面本身——登录页是表单，受保护页是外壳骨架——
 * 而不是一个「加载中」的转圈。等水合完、会话确认后再换成真内容。
 *
 * 主题：设置里的 auto 跟着系统走。SSR 时读不到设置，所以 `data-theme` 只在挂载后才写：
 * 挂载前暗色由 `<html class="dark">`（root 的主题防闪脚本）经 CSS 选择器兜住，
 * 不会先亮后暗。减弱透明度（Safari 的 prefers-reduced-transparency）和设置里关掉的
 * 「界面动画」同样落到 data 属性上，CSS 据此换成实底 / 关掉动效。
 */
export function UiRoot({ children }: { children: ReactNode }) {
  const theme = useSettingsStore((s) => s.theme)
  const animationsEnabled = useSettingsStore((s) => s.animationsEnabled)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const reduceTransparency = useMediaQuery('(prefers-reduced-transparency: reduce)')
  const systemReduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  // 放在媒体查询之后声明：同一轮 effect 里先拿到系统主题，再一起写 data-theme
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const dark = theme === 'dark' || (theme === 'auto' && systemDark)
  return (
    <div
      className="hig"
      data-theme={mounted ? (dark ? 'dark' : 'light') : undefined}
      data-reduce-motion={mounted && (!animationsEnabled || systemReduceMotion) ? 'true' : undefined}
      data-reduce-transparency={mounted && reduceTransparency ? 'true' : undefined}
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
