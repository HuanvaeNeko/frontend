import { cleanup, fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Conversation } from '@/features/chat/store/chatStore'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { contactFriendPath, contactGroupPath, ROUTES } from '@/lib/routes'
import type { MyGroup } from '@/types'
import { i18nFactory, navigationFactory } from './chatMocks'
import { renderHig } from './testUtils'

const spies = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), getPublicGroupInfo: vi.fn(), fold: 'desktop' as 'desktop' | 'phone' }))
vi.mock('@/i18n/I18nProvider', () => i18nFactory())
vi.mock('@/lib/navigation', () => navigationFactory(spies))
vi.mock('@/features/chat/api/groups', () => ({ groupsApi: { getPublicGroupInfo: spies.getPublicGroupInfo } }))
// happy-dom 的视口固定是桌面宽度；折叠态（手机布局才显示返回键）在这里手动切
vi.mock('@/components/shell/useShellFold', () => ({ useShellFold: () => spies.fold }))

import { ChatWindowHeader } from '../ChatWindowHeader'

const friend: Conversation = { id: 'bob', type: 'friend', name: 'Bob', avatar: undefined, unreadCount: 0 }
const group: Conversation = { id: 'g-1', type: 'group', name: '周末徒步', avatar: undefined, unreadCount: 0 }

describe('ChatWindowHeader', () => {
  let push: typeof spies.push
  beforeEach(() => {
    spies.push.mockReset()
    spies.back.mockReset()
    spies.getPublicGroupInfo.mockReset()
    spies.getPublicGroupInfo.mockResolvedValue({ member_count: 3 })
    spies.fold = 'desktop'
    push = spies.push
    useFriendsStore.setState({ onlineStatus: new Map() })
    useGroupStore.setState({ myGroups: [] })
  })

  it('渲染头像、名字；好友不在线时副标题是「好友」', () => {
    renderHig(<ChatWindowHeader conversation={friend} />)
    expect(screen.getByTestId('chat-header-name')).toHaveTextContent('Bob')
    expect(screen.getByTestId('chat-header-subtitle')).toHaveTextContent('chat.window.friend')
  })

  it('好友在线（friendsStore 或会话自带 online）显示在线', () => {
    useFriendsStore.setState({ onlineStatus: new Map([['bob', true]]) })
    const { unmount } = renderHig(<ChatWindowHeader conversation={friend} />)
    expect(screen.getByTestId('chat-header-subtitle')).toHaveTextContent('layout.online')
    unmount()

    useFriendsStore.setState({ onlineStatus: new Map() })
    renderHig(<ChatWindowHeader conversation={{ ...friend, online: true }} />)
    expect(screen.getByTestId('chat-header-subtitle')).toHaveTextContent('layout.online')
  })

  it('有未读时副标题显示「未读 N 条」', () => {
    renderHig(<ChatWindowHeader conversation={{ ...friend, unreadCount: 3 }} />)
    expect(screen.getByTestId('chat-header-subtitle')).toHaveTextContent('未读 3 条')
  })

  it('群聊副标题显示「群聊 · N 人」；/my 没带人数时拉公开群资料补上，拉不到就退回「群聊」', async () => {
    useGroupStore.setState({ myGroups: [{ group_id: 'g-1', member_count: 7 } as MyGroup] })
    const { unmount } = renderHig(<ChatWindowHeader conversation={group} />)
    expect(screen.getByTestId('chat-header-subtitle')).toHaveTextContent('群聊 · 7 人')
    expect(spies.getPublicGroupInfo).not.toHaveBeenCalled()
    unmount()

    useGroupStore.setState({ myGroups: [{ group_id: 'g-1' } as MyGroup] })
    spies.getPublicGroupInfo.mockResolvedValueOnce({ member_count: 12 })
    const first = renderHig(<ChatWindowHeader conversation={group} />)
    expect(await screen.findByText('群聊 · 12 人')).toBeInTheDocument()
    expect(spies.getPublicGroupInfo).toHaveBeenCalledWith('g-1')
    first.unmount()

    spies.getPublicGroupInfo.mockRejectedValueOnce(new Error('404'))
    renderHig(<ChatWindowHeader conversation={group} />)
    expect(screen.getByTestId('chat-header-subtitle')).toHaveTextContent('chat.window.group')
  })

  it('音视频通话进会议大厅', () => {
    renderHig(<ChatWindowHeader conversation={friend} />)
    fireEvent.click(screen.getByTestId('chat-header-call'))
    expect(push).toHaveBeenLastCalledWith(ROUTES.app.videoMeeting)
    fireEvent.click(screen.getByTestId('chat-header-video-call'))
    expect(push).toHaveBeenLastCalledWith(ROUTES.app.videoMeeting)
  })

  it('「更多」打开菜单：查看资料跳到对应的好友 / 群详情，菜单里也能发起通话', async () => {
    renderHig(<ChatWindowHeader conversation={friend} />)
    // 没点开之前菜单不在文档里
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(screen.getByTestId('chat-header-profile'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '查看资料' }))
    expect(push).toHaveBeenLastCalledWith(contactFriendPath('bob'))

    fireEvent.click(screen.getByTestId('chat-header-profile'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '音视频通话' }))
    expect(push).toHaveBeenLastCalledWith(ROUTES.app.videoMeeting)
  })

  it('群聊的查看资料跳群详情', async () => {
    renderHig(<ChatWindowHeader conversation={group} />)
    fireEvent.click(screen.getByTestId('chat-header-profile'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '查看资料' }))
    expect(push).toHaveBeenCalledWith(contactGroupPath('g-1'))
  })

  it('群聊菜单多一项「群管理」跳群管理页；好友菜单没有这一项', async () => {
    renderHig(<ChatWindowHeader conversation={group} />)
    fireEvent.click(screen.getByTestId('chat-header-profile'))
    // 这条文案走 messages.ts（chatMocks 的 t 返回 key），其余菜单项走本地 text.ts
    fireEvent.click(await screen.findByRole('menuitem', { name: 'chat.window.groupManage' }))
    expect(push).toHaveBeenLastCalledWith(contactGroupPath('g-1'))
    cleanup()

    renderHig(<ChatWindowHeader conversation={friend} />)
    fireEvent.click(screen.getByTestId('chat-header-profile'))
    await screen.findByRole('menuitem', { name: '查看资料' })
    expect(screen.queryByRole('menuitem', { name: 'chat.window.groupManage' })).toBeNull()
  })

  it('桌面布局没有返回键；手机布局显示返回键，点一下回列表页（push，不走 history.back：深链 / 刷新时历史里没有列表）', () => {
    const { unmount } = renderHig(<ChatWindowHeader conversation={friend} />)
    expect(screen.queryByTestId('chat-header-back')).toBeNull()
    unmount()

    spies.fold = 'phone'
    renderHig(<ChatWindowHeader conversation={friend} />)
    fireEvent.click(screen.getByTestId('chat-header-back'))
    expect(spies.push).toHaveBeenCalledWith(ROUTES.app.chat)
    expect(spies.back).not.toHaveBeenCalled()
  })
})
