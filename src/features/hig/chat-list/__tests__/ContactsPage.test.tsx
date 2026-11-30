import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiscoveryGroupCard } from '@/api/discovery'
import type { Friend, PendingRequest, SentRequest } from '@/features/chat/api/friends'
import type { GroupInvitation, MyGroup, SentJoinRequest } from '@/features/chat/api/groups'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { ApiError } from '@/lib/apiEnvelope'
import ContactsPage from '../ContactsPage'
import { locationOf, renderAt } from './testUtils'

const hoisted = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  searchGroups: vi.fn(),
  applyToJoin: vi.fn(),
  getInvitations: vi.fn(),
  getSentJoinRequests: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
}))

// 只替换 useUiToast：其它框架组件保持原样
vi.mock('@/features/hig/framework', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hig/framework')>()),
  useUiToast: () => hoisted.toast,
}))

vi.mock('@/features/chat/api/groups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/chat/api/groups')>()),
  groupsApi: {
    ...(await importOriginal<typeof import('@/features/chat/api/groups')>()).groupsApi,
    searchGroups: hoisted.searchGroups,
    applyToJoin: hoisted.applyToJoin,
    getInvitations: hoisted.getInvitations,
    getSentJoinRequests: hoisted.getSentJoinRequests,
    acceptInvitation: hoisted.acceptInvitation,
    declineInvitation: hoisted.declineInvitation,
  },
}))

const FRIENDS: Friend[] = [
  { friend_id: 'bob', friend_nickname: 'Bob', friend_avatar_url: null, add_time: '2026-01-01T00:00:00Z', approve_reason: null, friend_remark: '老鲍', is_blacklisted: false, is_special_care: false },
  { friend_id: 'carol', friend_nickname: 'Carol', friend_avatar_url: null, add_time: '2026-01-02T00:00:00Z', approve_reason: null, friend_remark: null, is_blacklisted: true, is_special_care: false },
]
const GROUPS: MyGroup[] = [
  { group_id: 'hiking', group_name: '周末徒步群', group_avatar_url: null, role: 'owner', unread_count: 0, last_message_content: null, last_message_time: null, member_count: 12 },
  { group_id: 'bookclub', group_name: '读书会', group_avatar_url: null, role: 'member', unread_count: 2, last_message_content: '第七期书单', last_message_time: null },
]
const PENDING: PendingRequest[] = [
  { request_id: 'r1', request_user_id: 'dave', request_message: '我是戴夫', request_time: '2026-05-01T10:00:00', requester_nickname: 'Dave', requester_avatar_url: null },
]
const SENT: SentRequest[] = [
  { request_id: 's1', sent_to_user_id: 'erin', sent_message: null, sent_time: '2026-05-02T10:00:00', sent_to_nickname: null, sent_to_avatar_url: null },
]
const INVITATIONS: GroupInvitation[] = [
  { request_id: 'inv1', group_id: 'cycling', group_name: '周末骑行群', group_avatar_url: null, inviter_id: 'bob', inviter_nickname: '老鲍', inviter_avatar_url: null, message: '一起来骑行', created_at: '2026-05-03T10:00:00', expires_at: null },
]
const SENT_GROUP: SentJoinRequest[] = [
  { request_id: 'sg1', group_id: 'chess', group_name: '棋友会', group_avatar_url: null, message: '想下棋', status: 'pending', created_at: '2026-05-04T10:00:00' },
]
const CARD: DiscoveryGroupCard = {
  group_id: 'hiking',
  group_name: '周末徒步群',
  avatar_url: null,
  member_count: 12,
  join_approval_required: true,
  is_member: false,
}

const actions = {
  sendFriendRequest: vi.fn(),
  approveFriendRequest: vi.fn(),
  rejectFriendRequest: vi.fn(),
  removeFriend: vi.fn(),
  removeBlacklist: vi.fn(),
  loadFriends: vi.fn(),
  loadPendingRequests: vi.fn(),
  loadSentRequests: vi.fn(),
  createGroup: vi.fn(),
  loadMyGroups: vi.fn(),
}

beforeEach(() => {
  Object.values(hoisted.toast).forEach((fn) => fn.mockReset())
  hoisted.searchGroups.mockReset()
  hoisted.applyToJoin.mockReset()
  hoisted.getInvitations.mockReset().mockResolvedValue(INVITATIONS)
  hoisted.getSentJoinRequests.mockReset().mockResolvedValue(SENT_GROUP)
  hoisted.acceptInvitation.mockReset().mockResolvedValue({ joined: true })
  hoisted.declineInvitation.mockReset().mockResolvedValue(undefined)
  Object.values(actions).forEach((fn) => fn.mockReset())
  useFriendsStore.setState({
    friends: FRIENDS,
    pendingRequests: PENDING,
    sentRequests: SENT,
    isLoading: false,
    hasLoaded: true,
    error: null,
    ...actions,
  })
  useGroupStore.setState({ myGroups: GROUPS, isLoading: false, hasLoaded: true, error: null, createGroup: actions.createGroup, loadMyGroups: actions.loadMyGroups })
})

function submitFormOf(input: HTMLElement): void {
  const form = input.closest('form')
  if (!form) throw new Error('input 不在 form 里')
  fireEvent.submit(form)
}

const segment = (name: string | RegExp) => screen.getByRole('radio', { name })

describe('ContactsPage（HIG 分组列表）· 好友', () => {
  it('默认渲染好友分段：备注名优先、@id 副标题、发消息跳到会话', () => {
    const router = renderAt('/app/contacts', <ContactsPage />)

    expect(screen.getByRole('heading', { level: 1, name: '联系人' })).toBeInTheDocument()
    expect(segment('好友')).toHaveAttribute('aria-checked', 'true')
    const bob = screen.getByTestId('friend-bob')
    expect(within(bob).getByText('老鲍')).toBeInTheDocument()
    expect(within(bob).getByText('@bob')).toBeInTheDocument()
    expect(screen.getByTestId('friend-carol')).toHaveTextContent('Carol')
    // 已拉黑的好友带「已拉黑」标记
    expect(screen.getByTestId('friend-carol')).toHaveTextContent('已拉黑')

    fireEvent.click(screen.getByTestId('friend-message-bob'))
    expect(locationOf(router)).toBe('/app/chat/f-bob')
  })

  it('点好友行进资料页 /app/contacts/friends/:id；已拉黑的好友菜单里有「取消拉黑」', async () => {
    actions.removeBlacklist.mockResolvedValue(undefined)
    const router = renderAt('/app/contacts', <ContactsPage />)

    fireEvent.click(screen.getByTestId('friend-bob'))
    expect(locationOf(router)).toBe('/app/contacts/friends/bob')

    // 行本身的「发消息」在行外（button 不能嵌 button），但 testid 不变
    expect(screen.getByTestId('friend-message-bob')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('friend-message-bob'))
    expect(locationOf(router)).toBe('/app/chat/f-bob')

    // 已拉黑：菜单多一项「取消拉黑」
    fireEvent.contextMenu(screen.getByTestId('friend-carol'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '取消拉黑' }))
    await waitFor(() => expect(actions.removeBlacklist).toHaveBeenCalledWith('carol'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('取消拉黑'))
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    // 没拉黑的好友菜单里没有这一项
    fireEvent.contextMenu(screen.getByTestId('friend-bob'))
    await screen.findByRole('menuitem', { name: '删除好友' })
    expect(screen.queryByRole('menuitem', { name: '取消拉黑' })).not.toBeInTheDocument()
  })

  it('搜索框按名称 / id 过滤好友，无结果时提示', () => {
    renderAt('/app/contacts', <ContactsPage />)
    const search = screen.getByTestId('contacts-search')

    fireEvent.change(search, { target: { value: 'carol' } })
    expect(screen.queryByTestId('friend-bob')).not.toBeInTheDocument()
    expect(screen.getByTestId('friend-carol')).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'nobody' } })
    expect(screen.getByText('没有匹配的联系人')).toBeInTheDocument()
    // 搜索无结果时不显示「添加好友」空态按钮
    expect(screen.queryByTestId('contacts-empty-add-friend')).not.toBeInTheDocument()
  })

  it('没有好友时显示空态 + 添加好友入口', () => {
    useFriendsStore.setState({ friends: [] })
    const router = renderAt('/app/contacts', <ContactsPage />)
    expect(screen.getByText('还没有好友')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('contacts-empty-add-friend'))
    expect(locationOf(router)).toBe('/app/contacts?add=friend')
  })

  it('右键删除好友 → 警告框 → removeFriend(friend_id) 并提示', async () => {
    actions.removeFriend.mockResolvedValue(undefined)
    renderAt('/app/contacts', <ContactsPage />)

    fireEvent.contextMenu(screen.getByTestId('friend-bob'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '删除好友' }))
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('确定要删除好友 老鲍 吗？删除后将无法互相发送消息。')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '删除好友' })).toHaveAttribute('data-destructive', 'true')
    fireEvent.click(within(dialog).getByRole('button', { name: '删除好友' }))

    await waitFor(() => expect(actions.removeFriend).toHaveBeenCalledWith('bob'))
    expect(hoisted.toast.success).toHaveBeenCalledWith('已删除', '老鲍 已从好友列表移除')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('删除失败：toast 报错、清掉 store 的 error，警告框留着', async () => {
    actions.removeFriend.mockRejectedValue(new Error('服务器开小差'))
    renderAt('/app/contacts', <ContactsPage />)

    fireEvent.contextMenu(screen.getByTestId('friend-carol'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '删除好友' }))
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '删除好友' }))

    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('删除失败', '服务器开小差'))
    expect(useFriendsStore.getState().error).toBeNull()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('右键「发消息」也跳到会话', async () => {
    const router = renderAt('/app/contacts', <ContactsPage />)
    fireEvent.contextMenu(screen.getByTestId('friend-carol'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '发消息' }))
    expect(locationOf(router)).toBe('/app/chat/f-carol')
  })

  it('好友加载失败显示带「重试」的提示卡', () => {
    useFriendsStore.setState({ error: '网络错误' })
    renderAt('/app/contacts', <ContactsPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('网络错误')
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(actions.loadFriends).toHaveBeenCalledTimes(1)
  })
})

describe('ContactsPage · 分段导航', () => {
  it('点击分段用 replace 改写 ?tab=，回到好友时去掉参数', () => {
    const router = renderAt('/app/contacts', <ContactsPage />)

    fireEvent.click(segment('群聊'))
    expect(locationOf(router)).toBe('/app/contacts?tab=groups')
    expect(segment('群聊')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('contacts-groups')).toBeInTheDocument()
    expect(screen.getByTestId('group-hiking')).toHaveTextContent('周末徒步群')
    expect(screen.getByTestId('group-hiking')).toHaveTextContent('12 人')
    // 没有 member_count 的群退回角色文案
    expect(screen.getByTestId('group-bookclub')).toHaveTextContent('成员')

    fireEvent.click(segment('好友'))
    expect(locationOf(router)).toBe('/app/contacts')
    expect(screen.getByTestId('contacts-friends')).toBeInTheDocument()
  })

  it('点群行进群管理页 /app/contacts/groups/:id', () => {
    const router = renderAt('/app/contacts?tab=groups', <ContactsPage />)
    fireEvent.click(screen.getByTestId('group-hiking'))
    expect(locationOf(router)).toBe('/app/contacts/groups/hiking')
  })

  it('群行「发消息」跳到对应会话', () => {
    const router = renderAt('/app/contacts?tab=groups', <ContactsPage />)
    fireEvent.click(screen.getByTestId('group-message-hiking'))
    expect(locationOf(router)).toBe('/app/chat/g-hiking')
  })

  it('?tab=groups 直接进入群分段，入口按钮打开对应对话框', () => {
    const router = renderAt('/app/contacts?tab=groups', <ContactsPage />)
    expect(segment('群聊')).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByTestId('contacts-add-friend')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('contacts-join-group'))
    expect(locationOf(router)).toBe('/app/contacts?tab=groups&add=join-group')
  })

  it('?tab=groups&add=create-group：群分段的「创建群聊」按钮', () => {
    const router = renderAt('/app/contacts?tab=groups', <ContactsPage />)
    fireEvent.click(screen.getByTestId('contacts-create-group'))
    expect(locationOf(router)).toBe('/app/contacts?tab=groups&add=create-group')
  })

  it('切分段时丢掉 ?add=（不让上一个分段的对话框跟着过来）', () => {
    const router = renderAt('/app/contacts?tab=groups&add=join-group', <ContactsPage />)
    fireEvent.click(segment(/^申请/))
    expect(locationOf(router)).toBe('/app/contacts?tab=requests')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('群分段搜索按群名 / id 过滤', () => {
    renderAt('/app/contacts?tab=groups', <ContactsPage />)
    fireEvent.change(screen.getByTestId('contacts-search'), { target: { value: 'bookclub' } })
    expect(screen.queryByTestId('group-hiking')).not.toBeInTheDocument()
    expect(screen.getByTestId('group-bookclub')).toBeInTheDocument()
    fireEvent.change(screen.getByTestId('contacts-search'), { target: { value: 'zzz' } })
    expect(screen.getByText('试试其他搜索条件')).toBeInTheDocument()
  })

  it('?tab=requests：收到的好友申请可同意 / 拒绝，我发出的只读，分段上带待处理数', async () => {
    actions.approveFriendRequest.mockResolvedValue(undefined)
    actions.rejectFriendRequest.mockResolvedValue(undefined)
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    const dave = await screen.findByTestId('pending-request-dave')

    expect(segment(/申请/)).toHaveTextContent('1')
    expect(within(dave).getByText('Dave')).toBeInTheDocument()
    expect(within(dave).getByText('我是戴夫')).toBeInTheDocument()
    expect(within(dave).getByText('2026/05/01 10:00')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('approve-dave'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '已添加好友'))
    // 同意期间两颗按钮都禁用，等恢复可点再拒绝
    await waitFor(() => expect(screen.getByTestId('reject-dave')).toBeEnabled())

    fireEvent.click(screen.getByTestId('reject-dave'))
    await waitFor(() => expect(actions.rejectFriendRequest).toHaveBeenCalledWith('dave'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenLastCalledWith('已拒绝', '已拒绝该好友请求'))

    const erin = screen.getByTestId('sent-request-erin')
    expect(within(erin).getByText('@erin')).toBeInTheDocument()
    expect(screen.getByTestId('sent-status-erin')).toHaveTextContent('待处理')
    expect(screen.queryByRole('button', { name: /撤回|取消/ })).not.toBeInTheDocument()
  })

  it('同意 / 拒绝失败时 toast 报错', async () => {
    actions.approveFriendRequest.mockRejectedValue(new Error('boom'))
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    fireEvent.click(await screen.findByTestId('approve-dave'))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('失败', 'boom'))
    await waitFor(() => expect(screen.getByTestId('approve-dave')).toBeEnabled())
  })

  it('申请列表为空时四节都显示空提示', async () => {
    useFriendsStore.setState({ pendingRequests: [], sentRequests: [] })
    hoisted.getInvitations.mockResolvedValue([])
    hoisted.getSentJoinRequests.mockResolvedValue([])
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    expect(await screen.findByText('暂无新的好友请求')).toBeInTheDocument()
    expect(screen.getByText('暂无已发送的请求')).toBeInTheDocument()
    expect(screen.getByText('暂无群邀请')).toBeInTheDocument()
    expect(screen.getByText('暂无待审核的加群申请')).toBeInTheDocument()
    expect(screen.getByTestId('sent-requests')).toBeInTheDocument()
    expect(screen.queryByTestId('requests-loading')).not.toBeInTheDocument()
  })

  it('首次拉取完成前显示骨架屏，不先闪「暂无申请」', async () => {
    let resolveInvites: (value: GroupInvitation[]) => void = () => {}
    hoisted.getInvitations.mockReturnValue(
      new Promise<GroupInvitation[]>((resolve) => {
        resolveInvites = resolve
      }),
    )
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    const loading = screen.getByTestId('requests-loading')
    expect(loading).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText('暂无新的好友请求')).not.toBeInTheDocument()
    expect(screen.queryByTestId('pending-request-dave')).not.toBeInTheDocument()

    resolveInvites(INVITATIONS)
    expect(await screen.findByTestId('pending-request-dave')).toBeInTheDocument()
    expect(screen.queryByTestId('requests-loading')).not.toBeInTheDocument()
  })

  it('群邀请：接受 → 刷新我的群，已入群则移除该行；拒绝 → declineInvitation', async () => {
    actions.loadMyGroups.mockImplementation(async () => {
      useGroupStore.setState({ myGroups: [...GROUPS, { ...GROUPS[1], group_id: 'cycling', group_name: '周末骑行群' }] })
    })
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    const invite = await screen.findByTestId('invitation-inv1')
    expect(within(invite).getByText('周末骑行群')).toBeInTheDocument()
    expect(within(invite).getByText('老鲍 邀请你加入')).toBeInTheDocument()
    expect(within(invite).getByText('一起来骑行')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('accept-invite-inv1'))
    await waitFor(() => expect(hoisted.acceptInvitation).toHaveBeenCalledWith('inv1'))
    await waitFor(() => expect(actions.loadMyGroups).toHaveBeenCalled())
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '已加入群聊'))
    await waitFor(() => expect(screen.queryByTestId('invitation-inv1')).not.toBeInTheDocument())
  })

  it('群邀请：群开着入群审核时接受后行保留并提示等待审核；403 提示邀请已失效', async () => {
    hoisted.acceptInvitation.mockResolvedValue({ joined: false })
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    fireEvent.click(await screen.findByTestId('accept-invite-inv1'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '已同意邀请，等待管理员审核'))
    await waitFor(() => expect(screen.getByText('已同意邀请，等待管理员审核')).toBeInTheDocument())
    expect(screen.queryByTestId('accept-invite-inv1')).not.toBeInTheDocument()

    cleanup()
    hoisted.acceptInvitation.mockRejectedValue(new ApiError('权限不足', { status: 403, endpoint: '/api/groups/invitations/inv1/accept' }))
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    fireEvent.click(await screen.findByTestId('accept-invite-inv1'))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('失败', '群主已关闭好友推荐加群，这条邀请已失效'))
  })

  it('群邀请：拒绝 → declineInvitation 并移除该行', async () => {
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    fireEvent.click(await screen.findByTestId('decline-invite-inv1'))
    await waitFor(() => expect(hoisted.declineInvitation).toHaveBeenCalledWith('inv1'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('已拒绝', '已拒绝群邀请'))
    await waitFor(() => expect(screen.queryByTestId('invitation-inv1')).not.toBeInTheDocument())
  })

  it('我发出的加群申请：只读列表 + 待审核徽标 + 刷新按钮', async () => {
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    const row = await screen.findByTestId('sent-group-request-chess')
    expect(within(row).getByText('棋友会')).toBeInTheDocument()
    expect(within(row).getByText('想下棋')).toBeInTheDocument()
    expect(screen.getByTestId('sent-group-status-chess')).toHaveTextContent('等待审核')
    expect(screen.getByText('申请提交后无法撤回，请等待群主或管理员处理')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('sent-group-requests-refresh'))
    await waitFor(() => expect(hoisted.getSentJoinRequests).toHaveBeenCalledTimes(2))
  })

  it('群邀请加载失败：分区内提示 + 重试；重试按钮重新拉取', async () => {
    hoisted.getInvitations.mockRejectedValueOnce(new Error('网络断了'))
    renderAt('/app/contacts?tab=requests', <ContactsPage />)
    expect(await screen.findByText('网络断了')).toBeInTheDocument()
    expect(screen.getByText('加载群邀请失败')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('invites-refresh'))
    await waitFor(() => expect(screen.getByTestId('invitation-inv1')).toBeInTheDocument())
  })
})

describe('ContactsPage · URL 驱动的对话框（Sheet）', () => {
  it('?add=friend：空 ID 不发请求；填好后调用 sendFriendRequest 并用 replace 去掉参数', async () => {
    actions.sendFriendRequest.mockResolvedValue(undefined)
    const router = renderAt('/app/contacts?add=friend', <ContactsPage />)

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('添加好友')).toBeInTheDocument()
    const input = screen.getByTestId('add-friend-id')

    submitFormOf(input)
    expect(within(dialog).getByText('请输入用户ID')).toBeInTheDocument()
    expect(actions.sendFriendRequest).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '  dave ' } })
    fireEvent.change(screen.getByTestId('add-friend-reason'), { target: { value: ' 我是鲍勃 ' } })
    submitFormOf(input)

    await waitFor(() => expect(actions.sendFriendRequest).toHaveBeenCalledWith('dave', '我是鲍勃'))
    expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '好友请求已发送')
    await waitFor(() => expect(locationOf(router)).toBe('/app/contacts'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('?tab=groups&add=create-group：空名称被拦下；成功后 createGroup(名称, 描述, 审核) 并回到群分段', async () => {
    actions.createGroup.mockResolvedValue({ group_id: 'g-new', group_name: '新群', created_at: '2026-05-03T00:00:00Z' })
    const router = renderAt('/app/contacts?tab=groups&add=create-group', <ContactsPage />)

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('创建群聊')).toBeInTheDocument()
    const nameInput = screen.getByTestId('create-group-name')

    submitFormOf(nameInput)
    expect(within(dialog).getByText('请输入群名称')).toBeInTheDocument()
    expect(actions.createGroup).not.toHaveBeenCalled()

    fireEvent.change(nameInput, { target: { value: ' 新群 ' } })
    fireEvent.change(screen.getByTestId('create-group-desc'), { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('switch'))
    submitFormOf(nameInput)

    await waitFor(() => expect(actions.createGroup).toHaveBeenCalledWith('新群', undefined, false))
    expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '群聊创建成功')
    await waitFor(() => expect(locationOf(router)).toBe('/app/contacts?tab=groups'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('?tab=groups&add=join-group：搜索 → 结果卡片 → 申请加入；直接入群时刷新我的群', async () => {
    hoisted.searchGroups.mockResolvedValue([CARD])
    hoisted.applyToJoin.mockResolvedValue({ status: 'joined', message: 'ok' })
    actions.loadMyGroups.mockResolvedValue(undefined)
    const router = renderAt('/app/contacts?tab=groups&add=join-group', <ContactsPage />)

    await screen.findByRole('dialog')
    const keyword = screen.getByTestId('join-group-keyword')
    expect(screen.getByTestId('join-group-search')).toBeDisabled()

    fireEvent.change(keyword, { target: { value: '徒步群' } })
    submitFormOf(keyword)
    await waitFor(() => expect(hoisted.searchGroups).toHaveBeenCalledWith('徒步群'))
    const card = await screen.findByTestId('join-group-card-hiking')
    expect(within(card).getByText('周末徒步群')).toBeInTheDocument()
    expect(within(card).getByText('12 名成员')).toBeInTheDocument()
    expect(within(card).getByText('需审核')).toBeInTheDocument()

    fireEvent.change(screen.getByTestId('join-group-reason'), { target: { value: '想一起爬山' } })
    fireEvent.click(within(card).getByRole('button', { name: '申请加入' }))
    await waitFor(() => expect(hoisted.applyToJoin).toHaveBeenCalledWith('hiking', 'search', '想一起爬山'))
    await waitFor(() => expect(actions.loadMyGroups).toHaveBeenCalledTimes(1))
    expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '加入群聊成功')
    await waitFor(() => expect(locationOf(router)).toBe('/app/contacts?tab=groups'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('?add=join-group：群主关闭搜索加群（403）时按状态码提示', async () => {
    hoisted.searchGroups.mockResolvedValue([CARD])
    hoisted.applyToJoin.mockRejectedValue(new ApiError('Forbidden', { status: 403, endpoint: '/api/groups/hiking/apply' }))
    renderAt('/app/contacts?tab=groups&add=join-group', <ContactsPage />)

    const keyword = await screen.findByTestId('join-group-keyword')
    fireEvent.change(keyword, { target: { value: '徒步群' } })
    submitFormOf(keyword)
    const card = await screen.findByTestId('join-group-card-hiking')
    fireEvent.click(within(card).getByRole('button', { name: '申请加入' }))

    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('失败', '群主已关闭搜索加群'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('对话框里的「取消」按钮关闭对话框并去掉 ?add=', async () => {
    const router = renderAt('/app/contacts?add=friend', <ContactsPage />)
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(locationOf(router)).toBe('/app/contacts'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    cleanup()
  })
})
