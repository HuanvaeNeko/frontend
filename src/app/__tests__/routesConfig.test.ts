import { describe, expect, it } from 'vitest'
import routes from '../routes'

type Entry = { path?: string; file: string; children?: Entry[] }

/** 返回 path 所在的整条祖先链（layout 的 file 名），找不到返回 null */
function ancestryOf(entries: Entry[], path: string, chain: string[] = []): string[] | null {
  for (const entry of entries) {
    if (entry.path === path) return chain
    if (entry.children) {
      const found = ancestryOf(entry.children, path, [...chain, entry.file])
      if (found) return found
    }
  }
  return null
}

describe('路由表', () => {
  it('视频会议页不在登录守卫后面：访客拿着会议链接也能进（后端加入房间无需登录）', () => {
    // /app/* 整棵树挂在 ui 布局下，守卫不在路由表里，而在各页面自己的 UiShell → UiProtected 里；
    // 全屏页（会议、授权）不套 UiShell，所以没有守卫。这里确认它们直挂在布局下。
    expect(ancestryOf(routes as Entry[], 'app/video-meeting')).toEqual(['routes/ui.tsx'])
    const uiLayout = (routes as Entry[]).find((e) => e.file === 'routes/ui.tsx')
    expect(uiLayout?.children?.find((c) => c.path === 'app/video-meeting')?.file).toBe('routes/ui.video-meeting.tsx')
    expect(uiLayout?.children?.find((c) => c.path === 'app/oauth/authorize')?.file).toBe('routes/ui.oauth.authorize.tsx')
  })

  it('加入房间的 BFF 路由排在 api/* 之前', () => {
    const paths = (routes as Entry[]).map((r) => r.path)
    const join = paths.indexOf('api/webrtc/rooms/:roomId/join')
    expect(join).toBeGreaterThanOrEqual(0)
    expect(join).toBeLessThan(paths.indexOf('api/*'))
  })
})
