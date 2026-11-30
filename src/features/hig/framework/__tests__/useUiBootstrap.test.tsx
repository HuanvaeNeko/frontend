import { cleanup, render } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/store/authStore'
import { UI_RESTORE_PREFIXES } from '../routes'
import { useUiBootstrap } from '../useUiBootstrap'

// 只验「记路径」这一条副作用；实时消息的处理器注册不在这儿测
vi.mock('@/features/chat/hooks/useRealtimeMessages', () => ({ useRealtimeMessages: () => null }))

function Probe() {
  useUiBootstrap()
  return null
}

/** 在给定路径上挂一次壳的副作用（未登录：不连 WebSocket、不拉资料） */
function visit(path: string) {
  const router = createMemoryRouter([{ path: '*', element: <Probe /> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const lastVisited = () => localStorage.getItem('last_visited_path')

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null })
})

describe('useUiBootstrap：last_visited_path 只记主页面', () => {
  it.each(['/app/chat', '/app/chat/f-bob', '/app/contacts', '/app/settings/appearance'])('%s 是主页面，记下来', (path) => {
    visit(path)
    expect(lastVisited()).toBe(path)
  })

  it.each(['/app', '/app/files', '/app/profile', '/app/ai', '/app/bots', '/app/meeting/x', '/oauth/authorize'])('%s 不是主页面，不记', (path) => {
    visit(path)
    expect(lastVisited()).toBeNull()
  })

  it('白名单和 app-index 的恢复逻辑（消息 / 联系人 / 设置）对齐', () => {
    expect([...UI_RESTORE_PREFIXES]).toEqual(['/app/chat', '/app/contacts', '/app/settings'])
  })

  it('离开主页面不清掉上一次记的，下次进 /app 还能落回去', () => {
    visit('/app/contacts')
    cleanup()
    visit('/app/profile')
    expect(lastVisited()).toBe('/app/contacts')
  })
})
