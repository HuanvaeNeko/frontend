import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { RouterProvider, createMemoryRouter, useParams } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import ChatPage, { provisionalConversation } from '../ChatPage'

vi.mock('@/i18n/I18nProvider', async () => {
  const { messages } = await import('@/i18n/messages')
  const t = (key: string, params?: Record<string, string | number>) => {
    const value = key.split('.').reduce<unknown>((acc, segment) => {
      if (!acc || typeof acc !== 'object') return undefined
      return (acc as Record<string, unknown>)[segment]
    }, messages['zh-CN'] as unknown)
    const raw = typeof value === 'string' ? value : key
    if (!params) return raw
    return raw.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`))
  }
  return { useI18n: () => ({ locale: 'zh-CN', t }) }
})

const foldState = vi.hoisted(() => ({ fold: 'desktop' as 'desktop' | 'tablet' | 'phone' }))
vi.mock('@/components/shell/useShellFold', () => ({ useShellFold: () => foldState.fold }))

const routeState = vi.hoisted(() => ({ status: 'loading' as string }))
vi.mock('@/features/chat/hooks/useRouteConversation', () => ({
  useRouteConversation: () => routeState.status,
}))

// 只看这一页怎么编排，不测列表 / 聊天窗内部
vi.mock('@/features/hig/chat-list/ConversationListPane', () => ({
  ConversationListPane: ({ selectedId }: { selectedId: string | null }) => <div data-testid="list-stub">{selectedId ?? 'none'}</div>,
}))
vi.mock('@/features/hig/chat-window/ChatWindowPane', () => ({
  ChatWindowPane: ({ provisional }: { provisional?: { id: string; type: string } }) => (
    <div data-testid="window-stub">{provisional ? `provisional:${provisional.type}:${provisional.id}` : 'selected'}</div>
  ),
}))
vi.mock('@/features/hig/framework', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/hig/framework')>()
  return {
    ...actual,
    UiShell: ({ list, children }: { list?: ReactNode; children: ReactNode }) => (
      <div>
        {list}
        {children}
      </div>
    ),
  }
})

/** 路由文件（ui.chat.tsx）就是这样把 URL 参数交给页面的 */
function RoutedChatPage() {
  const { conversationId } = useParams()
  return <ChatPage conversationId={conversationId} />
}

function renderPage(path: string) {
  const router = createMemoryRouter([{ path: '/app/chat/:conversationId?', element: <RoutedChatPage /> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

beforeEach(() => {
  routeState.status = 'loading'
  foldState.fold = 'desktop'
  localStorage.clear()
  useAuthStore.setState({ user: { user_id: 'u1', nickname: '测试' }, isAuthenticated: true, isRestoring: false, error: null })
  useProfileStore.setState({ profile: null, isLoading: false, error: null })
})

describe('provisionalConversation', () => {
  it('只凭 URL 拼出临时会话；解析不了的 id 给 null', () => {
    expect(provisionalConversation('f-bob')).toEqual({ id: 'bob', type: 'friend', name: '', unreadCount: 0 })
    expect(provisionalConversation('g-0199-abc')).toEqual({ id: '0199-abc', type: 'group', name: '', unreadCount: 0 })
    expect(provisionalConversation('conv-a-b')).toBeNull()
    expect(provisionalConversation('f-')).toBeNull()
  })
})

describe('ChatPage（HIG）', () => {
  it('资料还在路上、URL 里有会话 id：先挂聊天窗 + 临时会话，消息请求不用等好友列表', () => {
    renderPage('/app/chat/f-bob')
    expect(screen.getByTestId('window-stub').textContent).toBe('provisional:friend:bob')
    expect(screen.getByTestId('list-stub').textContent).toBe('f-bob')
  })

  it('资料到了：聊天窗自己改读 store 里的真会话，临时会话继续带着兜底（防 convKey 闪空重拉）', () => {
    routeState.status = 'ready'
    renderPage('/app/chat/f-bob')
    // 聊天窗内部是 `selected ?? provisional`；这里只断言 provisional 仍在传
    expect(screen.getByTestId('window-stub').textContent).toBe('provisional:friend:bob')
  })

  it('URL 里的 id 解析不出来：不硬挂聊天窗，照旧整栏等', () => {
    renderPage('/app/chat/conv-a-b')
    expect(screen.queryByTestId('window-stub')).toBeNull()
  })

  it('没选会话：桌面下列表和空态并排', () => {
    renderPage('/app/chat')
    expect(screen.getByTestId('list-stub').textContent).toBe('none')
    expect(screen.queryByTestId('window-stub')).toBeNull()
  })

  it('平板（768–1023）：选了会话也是列表栏 + 会话窗并排，不再二选一', () => {
    foldState.fold = 'tablet'
    renderPage('/app/chat/f-bob')
    expect(screen.getByTestId('list-stub').textContent).toBe('f-bob')
    expect(screen.getByTestId('window-stub').textContent).toBe('provisional:friend:bob')
  })

  it('手机：选了会话只显示会话窗，列表让位；没选会话只显示列表', () => {
    foldState.fold = 'phone'
    renderPage('/app/chat/f-bob')
    expect(screen.getByTestId('window-stub').textContent).toBe('provisional:friend:bob')
    expect(screen.queryByTestId('list-stub')).toBeNull()
    cleanup()
    renderPage('/app/chat')
    expect(screen.getByTestId('list-stub').textContent).toBe('none')
    expect(screen.queryByTestId('window-stub')).toBeNull()
  })
})
