import { render, screen, waitFor } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import routes from '../../routes'
import UiSettingsSectionRoute, { loader as uiSettingsSectionLoader } from '../ui.settings.$section'
import UiSettingsRoute, { loader as uiSettingsLoader } from '../ui.settings'

interface RouteEntry { file: string; path?: string; index?: boolean; children?: RouteEntry[] }

/** 把 @react-router/dev/routes 的 RouteConfig 拍平成 "file@fullPath" */
function flatten(entries: RouteEntry[], prefix = ''): string[] {
  const out: string[] = []
  for (const e of entries) {
    const full = e.index ? `${prefix}/` : e.path ? `${prefix}/${e.path}` : prefix
    out.push(`${e.file}@${full || '/'}`)
    if (e.children) out.push(...flatten(e.children, e.path ? `${prefix}/${e.path}` : prefix))
  }
  return out
}

const uiLayout = () => (routes as unknown as RouteEntry[]).find((e) => e.file === 'routes/ui.tsx')

/** ui 布局下某个路径对应的路由模块文件名；找不到返回 undefined */
function uiChildFile(path: string): string | undefined {
  return uiLayout()?.children?.find((c) => c.path === path)?.file
}

describe('路由表：ui 布局承载 /app/*（HIG 界面）', () => {
  it('ui.tsx 之下有 /app/chat 与 /app/chat/:conversationId，旧的 routes/chat.tsx、app-shell.tsx 不再注册', () => {
    const flat = flatten(routes as unknown as RouteEntry[])
    expect(flat).toContain('routes/ui.tsx@/')
    expect(flat.some((x) => x.startsWith('routes/ui.chat.tsx@/app/chat/:conversationId'))).toBe(true)
    expect(flat.some((x) => x.startsWith('routes/chat.tsx@'))).toBe(false)
    expect(flat.some((x) => x.startsWith('routes/settings.tsx@'))).toBe(false)
    expect(flat.some((x) => x.startsWith('routes/app-shell.tsx@'))).toBe(false)
    expect(flat.some((x) => x.startsWith('routes/protected-layout.tsx@'))).toBe(false)
    // 正对照：flatten 读到了整张表
    expect(flat).toContain('routes/ui.video-meeting.tsx@/app/video-meeting')
  })

  it('工具页、AI 助手、资料页与聊天/联系人/设置同层（壳与守卫在页面组件里，不在路由表里）', () => {
    expect(uiChildFile('app/chat/:conversationId?')).toBe('routes/ui.chat.tsx')
    expect(uiChildFile('app/contacts')).toBe('routes/ui.contacts.tsx')
    // 联系人详情页与 app/contacts 同级（父路由不渲染 Outlet）
    expect(uiChildFile('app/contacts/friends/:userId')).toBe('routes/ui.contacts.friend.tsx')
    expect(uiChildFile('app/contacts/groups/:groupId')).toBe('routes/ui.contacts.group.tsx')
    expect(uiChildFile('app/settings')).toBe('routes/ui.settings.tsx')
    expect(
      uiLayout()?.children?.find((c) => c.path === 'app/settings')?.children?.map((c) => c.file),
    ).toEqual(['routes/ui.settings.$section.tsx'])
    expect(uiChildFile('app/profile')).toBe('routes/ui.profile.tsx')
    expect(uiChildFile('app/files')).toBe('routes/ui.files.tsx')
    expect(uiChildFile('app/meeting')).toBe('routes/ui.meeting.tsx')
    expect(uiChildFile('app/bots')).toBe('routes/ui.bots.tsx')
    expect(uiChildFile('app/miniapps')).toBe('routes/ui.miniapps.tsx')
    expect(uiChildFile('app/ai-chat')).toBe('routes/ui.ai.tsx')
    expect(uiChildFile('app/video-meeting')).toBe('routes/ui.video-meeting.tsx')
    expect(uiChildFile('app/oauth/authorize')).toBe('routes/ui.oauth.authorize.tsx')
    expect(uiChildFile('app/login')).toBe('routes/ui.login.tsx')
    expect(uiChildFile('app/register')).toBe('routes/ui.register.tsx')
    // /ui、/ui/* 旧预览地址 → 308 到 /app/*
    expect(flatten(routes as unknown as RouteEntry[]).filter((x) => x.startsWith('routes/ui.$.tsx@'))).toEqual([
      'routes/ui.$.tsx@/ui',
      'routes/ui.$.tsx@/ui/*',
    ])
  })

  it('legacy-layout 与旧的壳路由模块都不再注册；五条旧 URL 指向 legacy-redirect', () => {
    const flat = flatten(routes as unknown as RouteEntry[])
    for (const old of [
      'routes/legacy-layout.tsx',
      'routes/auth-layout.tsx',
      'routes/protected-layout.tsx',
      'routes/app-shell.tsx',
      'routes/chat.tsx',
      'routes/friends.tsx',
      'routes/groups.tsx',
      'routes/files.tsx',
      'routes/webrtc.tsx',
      'routes/devices.tsx',
      'routes/settings.tsx',
      'routes/profile.tsx',
      'routes/ai-chat.tsx',
    ]) {
      expect(flat.some((x) => x.startsWith(`${old}@`))).toBe(false)
    }
    // shell/ 目录下只剩 legacy-redirect
    const shellModules = flat.filter((x) => x.startsWith('routes/shell/'))
    expect(shellModules).toHaveLength(5)
    for (const path of ['/app/friends', '/app/groups', '/app/webrtc', '/app/devices', '/app/group-chat']) {
      expect(shellModules).toContain(`routes/shell/legacy-redirect.tsx@${path}`)
    }
  })

  it.each([
    ['没有分区名', '/app/settings', uiSettingsLoader],
    ['非法分区', '/app/settings/nope', uiSettingsSectionLoader],
  ])('设置路由 %s 时在 loader 里跳回 appearance（%s）', (_name, entry, loader) => {
    // 变异实测：把校验去掉本条红——非法 section 不会被拦下，SettingsPage 会拿它去查
    // 分区表，undefined 当组件用，React 抛错/白屏。改道发生在 loader（服务端整页请求也会跳），
    // 不靠客户端 <Navigate>：那样 SSR 首帧是一张空页。
    // 目标分区用一个空元素接住：这里只测「被拦下并改道」，不让真的 SettingsPage 在没有
    // Provider 的环境里挂载（它会在后台拉 /api/session，留下未处理的网络错误）。
    const router = createMemoryRouter(
      [
        { path: '/app/settings', loader, element: <UiSettingsRoute />, children: [{ path: ':section', loader: uiSettingsSectionLoader, element: <UiSettingsSectionRoute /> }] },
        { path: '/app/settings/appearance', element: <div data-testid="appearance-stub" /> },
      ],
      { initialEntries: [entry] },
    )
    render(<RouterProvider router={router} />)
    return waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/settings/appearance')
      expect(screen.getByTestId('appearance-stub')).toBeInTheDocument()
    })
  })
})
