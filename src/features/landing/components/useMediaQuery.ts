'use client'

import { useEffect, useState } from 'react'

/**
 * 订阅一个媒体查询。SSR 和水合后的第一帧恒为 false，挂载后才读真值：
 * 落地页所有「按视口切换布局」的决定都走这里，这样服务端 HTML 和客户端首帧一定一致，
 * 不会因为两边的 matchMedia 结果不同而水合报错。
 *
 * 读的是 window.matchMedia 而不是裸 matchMedia：测试里 happy-dom 的 window 不是 globalThis，
 * 直接改 window 上的那个才生效（见 useScrollDrive.test.tsx）。
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(query)
    const onChange = () => setMatches(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])

  return matches
}
