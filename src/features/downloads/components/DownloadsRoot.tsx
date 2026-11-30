import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { useEffect, useState, type ReactNode } from 'react'
import { LazyMotion, domAnimation } from 'motion/react'

/**
 * `/downloads` 的主题根。`/ui` 走 UiRoot，这一页不在那个 layout 下，
 * 所以把 UiRoot 里「挂载后再决定主题 / 减弱动效 / 降低透明度」的那段搬过来。
 *
 * SSR 时不输出 `data-theme`（服务端不知道用户系统主题），由 `html.dark .hig:not([data-theme])`
 * 兜住首屏；挂载后再按设置写入明确的 light / dark，避免水合不一致。
 */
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

export function DownloadsRoot({ children }: { children: ReactNode }) {
  const theme = useSettingsStore((s) => s.theme)
  const animationsEnabled = useSettingsStore((s) => s.animationsEnabled)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const systemReduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const reduceTransparency = useMediaQuery('(prefers-reduced-transparency: reduce)')
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const dark = theme === 'dark' || (theme === 'auto' && systemDark)
  const reduceMotion = !animationsEnabled || systemReduceMotion

  return (
    <div
      className="hig dl-root"
      data-theme={mounted ? (dark ? 'dark' : 'light') : undefined}
      data-reduce-motion={mounted && reduceMotion ? 'true' : undefined}
      data-reduce-transparency={mounted && reduceTransparency ? 'true' : undefined}
    >
      <div className="hig-wallpaper" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <LazyMotion features={domAnimation} strict>
        {children}
      </LazyMotion>
    </div>
  )
}
