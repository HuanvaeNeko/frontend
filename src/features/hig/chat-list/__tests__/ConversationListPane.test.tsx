import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UnifiedConversation } from '@/features/chat/hooks/useUnifiedConversations'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { usePinnedStore } from '@/features/chat/store/pinnedStore'
import { ConversationListPane } from '../ConversationListPane'
import { locationOf, renderAt } from './testUtils'

const hoisted = vi.hoisted(() => ({
  conversations: { conversations: [] as UnifiedConversation[], status: 'ready' as 'loading' | 'ready' },
  markConversationRead: vi.fn(),
}))

vi.mock('@/features/chat/hooks/useUnifiedConversations', () => ({
  useUnifiedConversations: () => hoisted.conversations,
}))

vi.mock('@/features/chat/hooks/useRealtimeMessages', () => ({
  markConversationRead: hoisted.markConversationRead,
}))

const HOBBIT: UnifiedConversation = {
  id: 'f-bob',
  kind: 'friend',
  targetId: 'bob',
  name: 'Bob',
  avatarUrl: null,
  preview: '周末去爬山吗？',
  lastMessageTime: new Date(2024, 4, 2, 10, 0).toISOString(),
  unreadCount: 120,
  pinned: true,
  blacklisted: false,
}
const ALICE_BOT: UnifiedConversation = {
  id: 'f-carol',
  kind: 'friend',
  targetId: 'carol',
  name: 'Carol',
  avatarUrl: null,
  preview: null,
  lastMessageTime: null,
  unreadCount: 0,
  pinned: false,
  blacklisted: true,
}
const HIKING: UnifiedConversation = {
  id: 'g-hiking',
  kind: 'group',
  targetId: 'hiking',
  name: '周末徒步群',
  avatarUrl: null,
  preview: '[图片]',
  lastMessageTime: new Date(2024, 4, 2, 9, 30).toISOString(),
  unreadCount: 3,
  pinned: false,
  blacklisted: false,
}

const loadFriends = vi.fn()
const loadMyGroups = vi.fn()
const togglePin = vi.fn()

beforeEach(() => {
  hoisted.markConversationRead.mockReset()
  loadFriends.mockReset()
  loadMyGroups.mockReset()
  togglePin.mockReset()
  useFriendsStore.setState({ error: null, loadFriends })
  useGroupStore.setState({ error: null, loadMyGroups })
  usePinnedStore.setState({ pinned: ['f-bob'], toggle: togglePin })
  hoisted.conversations = { conversations: [HOBBIT, ALICE_BOT, HIKING], status: 'ready' }
})

/** 打开标题栏「新建」菜单并点一项（添加好友 / 创建群聊 / 加入群聊） */
async function chooseNew(item: string) {
  fireEvent.click(screen.getByTestId('list-new'))
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
}

describe('ConversationListPane（HIG 侧栏列表）', () => {
  it('渲染会话行：名称、预览、时间、未读角标、置顶标记', () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)

    const bob = screen.getByTestId('conversation-f-bob')
    expect(within(bob).getByText('Bob')).toBeInTheDocument()
    expect(within(bob).getByText('周末去爬山吗？')).toBeInTheDocument()
    expect(within(bob).getByText('5/2 10:00')).toBeInTheDocument()
    // 120 条未读 → Badge 溢出成 99+
    expect(within(bob).getByText('99+')).toBeInTheDocument()
    expect(within(bob).getByLabelText('已置顶')).toBeInTheDocument()

    const carol = screen.getByTestId('conversation-f-carol')
    expect(within(carol).getByText('暂无消息')).toBeInTheDocument()
    expect(within(carol).queryByText('已置顶')).not.toBeInTheDocument()
    expect(within(carol).queryByText('99+')).not.toBeInTheDocument()
    // 没有未读就不渲染角标（而不是渲染一个 0）
    expect(within(carol).queryByText('0')).not.toBeInTheDocument()

    const hiking = screen.getByTestId('conversation-g-hiking')
    expect(within(hiking).getByText('周末徒步群')).toBeInTheDocument()
    expect(within(hiking).getByText('[群聊]')).toBeInTheDocument()
    expect(within(hiking).getByText('3')).toBeInTheDocument()
  })

  it('置顶会话排在最前，各有「置顶」「消息」小节标题', () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    const rows = screen.getAllByTestId(/^conversation-(f|g)-/)
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual(['conversation-f-bob', 'conversation-f-carol', 'conversation-g-hiking'])
    const list = screen.getByTestId('conversation-list')
    const headers = within(list).getAllByText(/^(置顶|消息)$/).map((el) => el.textContent)
    expect(headers).toEqual(['置顶', '消息'])
    // 置顶小节里只有 Bob，「消息」小节从 Carol 开始
    expect(rows[0].compareDocumentPosition(within(list).getByText('消息')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('没有置顶会话时不显示「置顶」小节', () => {
    hoisted.conversations = { conversations: [ALICE_BOT, HIKING], status: 'ready' }
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    expect(screen.queryByText('置顶')).not.toBeInTheDocument()
    expect(screen.getByText('消息')).toBeInTheDocument()
  })

  it('行是可聚焦的按钮，选中行带 data-selected / aria-current', () => {
    renderAt('/app/chat', <ConversationListPane selectedId="g-hiking" />)

    const selected = screen.getByTestId('conversation-g-hiking')
    expect(selected.tagName).toBe('BUTTON')
    expect(selected).toHaveClass('hig-sidebar-row')
    expect(selected).toHaveAttribute('data-selected', 'true')
    expect(selected).toHaveAttribute('aria-current', 'true')
    expect(screen.getByTestId('conversation-f-bob')).not.toHaveAttribute('data-selected')
  })

  it('点击行跳转到对应会话', () => {
    const router = renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    fireEvent.click(screen.getByTestId('conversation-g-hiking'))
    expect(locationOf(router)).toBe('/app/chat/g-hiking')
  })

  it('搜索框按名称 / 预览过滤，无结果时显示提示，搜索时不显示小节标题', () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    const search = screen.getByTestId('list-search')

    fireEvent.change(search, { target: { value: '爬山' } })
    expect(screen.getByTestId('conversation-f-bob')).toBeInTheDocument()
    expect(screen.queryByTestId('conversation-g-hiking')).not.toBeInTheDocument()
    expect(screen.queryByText('没有匹配的会话')).not.toBeInTheDocument()
    expect(screen.queryByText('置顶')).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.queryByTestId('conversation-f-bob')).not.toBeInTheDocument()
    expect(screen.getByText('没有匹配的会话')).toBeInTheDocument()

    fireEvent.change(search, { target: { value: '' } })
    expect(screen.getAllByTestId(/^conversation-(f|g)-/)).toHaveLength(3)
    expect(screen.getByText('置顶')).toBeInTheDocument()
  })

  it('右键菜单：取消置顶 / 置顶 调用 pinnedStore.toggle', async () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)

    fireEvent.contextMenu(screen.getByTestId('conversation-f-bob'))
    expect(await screen.findByRole('menu')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: '取消置顶' }))
    expect(togglePin).toHaveBeenCalledWith('f-bob')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    fireEvent.contextMenu(screen.getByTestId('conversation-g-hiking'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '置顶' }))
    expect(togglePin).toHaveBeenCalledWith('g-hiking')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })

  it('键盘（ContextMenu 键 / Shift+F10）也能打开菜单并置顶，关闭后焦点回到行上', async () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    const hiking = screen.getByTestId('conversation-g-hiking')

    fireEvent.keyDown(hiking, { key: 'ContextMenu' })
    fireEvent.click(await screen.findByRole('menuitem', { name: '置顶' }))
    expect(togglePin).toHaveBeenCalledWith('g-hiking')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(hiking).toHaveFocus()

    fireEvent.keyDown(hiking, { key: 'F10', shiftKey: true })
    expect(await screen.findByRole('menu')).toBeInTheDocument()
  })

  it('触屏长按行也能打开菜单，提前抬起则取消', async () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    const row = screen.getByTestId('conversation-g-hiking')

    // 按下后不到 500ms 就抬起 → 不开菜单
    fireEvent.pointerDown(row, { pointerType: 'touch' })
    fireEvent.pointerUp(row)
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    // 鼠标按下不算长按
    fireEvent.pointerDown(row, { pointerType: 'mouse' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    fireEvent.pointerUp(row)

    // 按住 500ms → 打开，焦点在行上
    fireEvent.pointerDown(row, { pointerType: 'touch' })
    expect(await screen.findByRole('menu', {}, { timeout: 2000 })).toBeInTheDocument()
    expect(row).toHaveFocus()
  }, 10000)

  it('右键「标记已读」按会话类型调用 markConversationRead，无未读时禁用', async () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)

    fireEvent.contextMenu(screen.getByTestId('conversation-g-hiking'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '标记已读' }))
    expect(hoisted.markConversationRead).toHaveBeenCalledWith('group', 'hiking')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    fireEvent.contextMenu(screen.getByTestId('conversation-f-bob'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '标记已读' }))
    expect(hoisted.markConversationRead).toHaveBeenCalledWith('friend', 'bob')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    fireEvent.contextMenu(screen.getByTestId('conversation-f-carol'))
    expect(await screen.findByRole('menuitem', { name: '标记已读' })).toBeDisabled()
  })

  it('pointerdown 落在菜单项上不会提前卸载菜单（真实鼠标先 pointerdown 再 click）', async () => {
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    fireEvent.contextMenu(screen.getByTestId('conversation-f-bob'))
    const menu = await screen.findByRole('menu')
    // 菜单在 portal 里；真实鼠标是先 pointerdown 再 click，pointerdown 落在菜单上不能把菜单卸载掉
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: '取消置顶' }))
    expect(menu).toBeInTheDocument()
    expect(screen.getByTestId('conversation-f-bob')).toHaveAttribute('data-menu-open', 'true')
  })

  it('「新建」菜单跳到联系人页并带上对应参数', async () => {
    const router = renderAt('/app/chat', <ConversationListPane selectedId={null} />)

    await chooseNew('添加好友')
    expect(locationOf(router)).toBe('/app/contacts?add=friend')

    await chooseNew('创建群聊')
    expect(locationOf(router)).toBe('/app/contacts?tab=groups&add=create-group')

    await chooseNew('加入群聊')
    expect(locationOf(router)).toBe('/app/contacts?tab=groups&add=join-group')
  })

  it('加载中显示骨架行；没有会话时显示空态和添加好友入口', () => {
    hoisted.conversations = { conversations: [], status: 'loading' }
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    // 不再整栏转圈：按真实会话行的形状画骨架
    const loading = screen.getByRole('status')
    expect(loading).toHaveAttribute('aria-label', '加载中...')
    expect(loading).toHaveAttribute('data-testid', 'list-loading')
    expect(loading.querySelectorAll('.hig-boot-row')).toHaveLength(7)
    cleanup()

    hoisted.conversations = { conversations: [], status: 'ready' }
    const router = renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    expect(screen.getByText('还没有会话，先去添加好友或创建群聊')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('list-empty-add-friend'))
    expect(locationOf(router)).toBe('/app/contacts?add=friend')
  })

  it('任一 store 出错时显示错误空态，重试同时重新拉好友和群', () => {
    useFriendsStore.setState({ error: '网络错误' })
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)

    expect(screen.getByText('加载失败')).toBeInTheDocument()
    expect(screen.getByText('网络错误')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(loadFriends).toHaveBeenCalledTimes(1)
    expect(loadMyGroups).toHaveBeenCalledTimes(1)
  })

  it('群 store 出错同样进入错误态', () => {
    useGroupStore.setState({ error: '群列表挂了' })
    renderAt('/app/chat', <ConversationListPane selectedId={null} />)
    expect(screen.getByText('加载失败')).toBeInTheDocument()
    expect(screen.getByText('群列表挂了')).toBeInTheDocument()
    expect(screen.queryByTestId('conversation-list')).not.toBeInTheDocument()
  })
})
