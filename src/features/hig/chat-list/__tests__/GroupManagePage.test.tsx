import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/features/auth/store/authStore'
import type { Group, GroupMember, GroupNotice, JoinRequest } from '@/features/chat/api/groups'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { ApiError } from '@/lib/apiEnvelope'
import { GroupManagePage } from '../GroupManagePage'
import { locationOf, renderAt } from './testUtils'

const hoisted = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  api: {
    getGroupDetail: vi.fn(),
    getMembers: vi.fn(),
    getNotices: vi.fn(),
    getJoinRequests: vi.fn(),
    approveJoinRequest: vi.fn(),
    rejectJoinRequest: vi.fn(),
    transferOwner: vi.fn(),
    leaveGroup: vi.fn(),
    disbandGroup: vi.fn(),
    muteMember: vi.fn(),
    unmuteMember: vi.fn(),
    setAdmin: vi.fn(),
    removeAdmin: vi.fn(),
    removeMember: vi.fn(),
    inviteMembers: vi.fn(),
    createNotice: vi.fn(),
    updateNotice: vi.fn(),
    deleteNotice: vi.fn(),
    updateJoinPolicy: vi.fn(),
    uploadGroupAvatar: vi.fn(),
  },
}))

vi.mock('@/features/hig/framework', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hig/framework')>()),
  useUiToast: () => hoisted.toast,
}))

vi.mock('@/features/chat/api/groups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/chat/api/groups')>()),
  groupsApi: {
    ...(await importOriginal<typeof import('@/features/chat/api/groups')>()).groupsApi,
    ...hoisted.api,
  },
}))

const GROUP: Group = {
  group_id: 'hiking',
  group_name: '周末徒步群',
  group_avatar_url: null,
  group_description: '每周末爬山',
  creator_id: 'alice',
  created_at: '2026-03-01T00:00:00Z',
  status: 'active',
  member_count: 3,
  join_approval_required: true,
  admin_can_approve: true,
  card_share_scope: 'all_members',
  qr_show_scope: 'admins',
  search_scope: 'everyone',
  allow_join_via_qr: true,
  allow_join_via_search: true,
  allow_join_via_referral: false,
}
const member = (user_id: string, role: GroupMember['role'], extra: Partial<GroupMember> = {}): GroupMember => ({
  user_id,
  user_nickname: user_id.toUpperCase(),
  user_avatar_url: null,
  role,
  group_nickname: null,
  joined_at: '2026-03-01T00:00:00Z',
  join_method: 'qr',
  muted_until: null,
  ...extra,
})
const MEMBERS: GroupMember[] = [member('alice', 'owner'), member('bob', 'admin'), member('carol', 'member'), member('dave', 'member')]
const NOTICES: GroupNotice[] = [
  { id: 'n1', title: '周一爬山', content: '早上七点集合', publisher_id: 'alice', publisher_nickname: 'Alice', published_at: '2026-04-01T00:00:00Z', is_pinned: true, updated_at: '2026-04-01T00:00:00Z' },
]
const REQUESTS: JoinRequest[] = [
  { request_id: 'rq1', user_id: 'erin', user_nickname: 'Erin', user_avatar_url: null, message: '想参加', request_type: 'search_apply', user_accepted: false, created_at: '2026-05-01T10:00:00' },
  { request_id: 'rq2', user_id: 'frank', user_nickname: null, user_avatar_url: null, message: null, request_type: 'member_invite', user_accepted: true, created_at: '2026-05-02T10:00:00' },
]

const actions = {
  updateGroup: vi.fn(),
  loadMyGroups: vi.fn(),
  clearError: vi.fn(),
}

function signIn(user_id: string) {
  useAuthStore.setState({ user: { user_id } })
}

async function openMemberMenu(user_id: string, itemName: string): Promise<HTMLElement> {
  fireEvent.click(screen.getByTestId(`group-member-menu-${user_id}`))
  return screen.findByRole('menuitem', { name: itemName })
}

beforeEach(() => {
  Object.values(hoisted.toast).forEach((fn) => fn.mockReset())
  Object.values(hoisted.api).forEach((fn) => fn.mockReset().mockResolvedValue(undefined))
  hoisted.api.getGroupDetail.mockResolvedValue(GROUP)
  hoisted.api.getMembers.mockResolvedValue({ members: MEMBERS, total: MEMBERS.length })
  hoisted.api.getNotices.mockResolvedValue(NOTICES)
  hoisted.api.getJoinRequests.mockResolvedValue(REQUESTS)
  hoisted.api.updateJoinPolicy.mockImplementation(async (_id: string, patch: Partial<Group>) => ({ ...GROUP, ...patch }))
  hoisted.api.muteMember.mockResolvedValue({ muted_until: '2026-05-10T10:00:00Z' })
  hoisted.api.inviteMembers.mockResolvedValue({ results: [{ user_id: 'zed', success: true, message: 'ok' }] })
  hoisted.api.createNotice.mockResolvedValue({ id: 'n2', published_at: '2026-05-05T00:00:00Z' })
  hoisted.api.updateNotice.mockResolvedValue(undefined)
  Object.values(actions).forEach((fn) => fn.mockReset().mockResolvedValue(undefined))
  useGroupStore.setState({ myGroups: [], error: null, ...actions })
  signIn('alice')
})

describe('GroupManagePage（HIG 群管理页）· 群主', () => {
  it('手机布局的返回键回联系人「群」分区（push，不走 history.back）', async () => {
    stubViewport(390)
    const router = renderAt('/app/contacts/groups/g-1', <GroupManagePage groupId="g-1" />)
    fireEvent.click(await screen.findByTestId('group-detail-back'))
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/app/contacts?tab=groups'))
    vi.unstubAllGlobals()
  })

  it('渲染：资料区、入群与可见性、成员、公告、入群申请、退出 / 解散；发消息跳群会话', async () => {
    const router = renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)

    // 资料回来前是加载态
    expect(screen.getByText('加载中...')).toBeInTheDocument()
    expect(screen.queryByTestId('group-detail')).not.toBeInTheDocument()

    expect(await screen.findByTestId('group-detail-name')).toHaveTextContent('周末徒步群')
    expect(screen.getAllByText('每周末爬山')[0]).toBeInTheDocument()
    expect(screen.getByText(/3 名成员 · 正常/)).toBeInTheDocument()

    // 基本信息
    const info = screen.getByTestId('group-detail-info')
    expect(within(info).getByText('hiking')).toBeInTheDocument()
    expect(within(info).getByText('需审批')).toBeInTheDocument()

    // 入群与可见性（仅群主）
    expect(screen.getByTestId('group-detail-policy')).toBeInTheDocument()
    expect(screen.getByTestId('group-policy-approval')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('group-policy-admin-approve')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('group-policy-qr')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('group-policy-search')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('group-policy-referral')).toHaveAttribute('aria-checked', 'false')
    expect(screen.getAllByRole('radio', { name: '仅群主' })).toHaveLength(2)
    expect(screen.getByRole('radio', { name: '任何人' })).toHaveAttribute('aria-checked', 'true')
    // 二维码：群主和管理员（群名片那一组也有同名选项，但未选中）
    expect(screen.getAllByRole('radio', { name: '群主和管理员' }).filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1)

    // 成员：邀请入口 + 四个成员（角色 / 禁言标记）
    const members = screen.getByTestId('group-detail-members')
    expect(screen.getByTestId('group-invite-open')).toBeInTheDocument()
    expect(within(members).getByTestId('group-member-alice')).toHaveTextContent('ALICE')
    expect(within(members).getByTestId('group-member-alice')).toHaveTextContent('@alice · 群主')
    expect(within(members).getByTestId('group-member-bob')).toHaveTextContent('@bob · 管理员')
    expect(within(members).getByTestId('group-member-carol')).toHaveTextContent('@carol · 成员')
    // 自己和群主没有操作菜单；管理员和普通成员有
    expect(screen.queryByTestId('group-member-menu-alice')).not.toBeInTheDocument()
    expect(screen.getByTestId('group-member-menu-bob')).toBeInTheDocument()
    expect(screen.getByTestId('group-member-menu-carol')).toBeInTheDocument()

    // 公告：发布入口 + 置顶开关
    expect(screen.getByTestId('group-notice-create')).toBeInTheDocument()
    const notice = screen.getByTestId('group-notice-n1')
    expect(notice).toHaveTextContent('周一爬山')
    expect(notice).toHaveTextContent('早上七点集合')
    expect(notice).toHaveTextContent('Alice')
    expect(screen.getByTestId('group-notice-pin-n1')).toHaveAttribute('aria-checked', 'true')

    // 入群申请（群主总能审）
    expect(screen.getByTestId('group-detail-requests')).toBeInTheDocument()
    expect(await screen.findByTestId('group-request-rq1')).toHaveTextContent('Erin')
    expect(screen.getByTestId('group-request-rq1')).toHaveTextContent('想参加')
    expect(screen.getByTestId('group-request-rq1')).toHaveTextContent('主动申请入群')
    expect(screen.getByTestId('group-request-rq2')).toHaveTextContent('@frank')
    expect(screen.getByTestId('group-request-rq2')).toHaveTextContent('由群成员邀请，对方已同意，待你审批')

    // 危险操作：退出 + 解散
    expect(screen.getByTestId('group-leave')).toBeInTheDocument()
    expect(screen.getByTestId('group-disband')).toBeInTheDocument()
    // 群主 / 管理员能换头像
    expect(screen.getByTestId('group-avatar-button')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('group-detail-message'))
    expect(locationOf(router)).toBe('/app/chat/g-hiking')
  })

  it('改群名 / 群简介：Sheet 提交走 groupStore.updateGroup，页面立刻显示新值', async () => {
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    fireEvent.click(await screen.findByTestId('group-detail-name-row'))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('group-name-submit-input')).toHaveValue('周末徒步群')
    fireEvent.change(within(dialog).getByTestId('group-name-submit-input'), { target: { value: '  夜跑群 ' } })
    fireEvent.click(within(dialog).getByTestId('group-name-submit'))
    await waitFor(() => expect(actions.updateGroup).toHaveBeenCalledWith('hiking', { group_name: '夜跑群' }))
    await waitFor(() => expect(actions.clearError).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('group-detail-name')).toHaveTextContent('夜跑群')
    expect(hoisted.toast.success).toHaveBeenCalledWith('群名称已更新', undefined)

    fireEvent.click(screen.getByTestId('group-detail-description'))
    const descDialog = await screen.findByRole('dialog')
    fireEvent.change(within(descDialog).getByTestId('group-description-submit-input'), { target: { value: '改成夜跑' } })
    fireEvent.click(within(descDialog).getByTestId('group-description-submit'))
    await waitFor(() => expect(actions.updateGroup).toHaveBeenLastCalledWith('hiking', { group_description: '改成夜跑' }))
    expect(await screen.findByTestId('group-detail-description')).toHaveTextContent('改成夜跑')
  })

  it('改群名失败：错误显示在 Sheet 里，store 的 error 被清掉', async () => {
    actions.updateGroup.mockRejectedValue(new Error('名字重复'))
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    fireEvent.click(await screen.findByTestId('group-detail-name-row'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByTestId('group-name-submit-input'), { target: { value: '夜跑群' } })
    fireEvent.click(within(dialog).getByTestId('group-name-submit'))
    expect(await within(dialog).findByText('名字重复')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(actions.clearError).toHaveBeenCalled()
  })

  it('入群与可见性：开关 / 分段只发改动的那一项，成功后用返回值覆盖', async () => {
    hoisted.api.updateJoinPolicy.mockImplementation(async (_id: string, patch: Partial<Group>) => ({ ...GROUP, ...patch }))
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    fireEvent.click(await screen.findByTestId('group-policy-approval'))
    await waitFor(() => expect(hoisted.api.updateJoinPolicy).toHaveBeenCalledWith('hiking', { join_approval_required: false }))
    await waitFor(() => expect(screen.getByTestId('group-policy-approval')).toHaveAttribute('aria-checked', 'false'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('入群与可见性设置已更新', undefined))
    // 关掉审核后，「入群方式」行跟着变
    expect(screen.getByTestId('group-detail-info')).toHaveTextContent('允许直接加入')

    fireEvent.click(screen.getAllByRole('radio', { name: '仅群主' })[0])
    await waitFor(() => expect(hoisted.api.updateJoinPolicy).toHaveBeenLastCalledWith('hiking', { card_share_scope: 'owner_only' }))

    fireEvent.click(screen.getByTestId('group-policy-referral'))
    await waitFor(() => expect(hoisted.api.updateJoinPolicy).toHaveBeenLastCalledWith('hiking', { allow_join_via_referral: true }))
    expect(screen.getByTestId('group-policy-referral')).toHaveAttribute('aria-checked', 'true')
  })

  it('入群与可见性更新失败：toast 报错，开关回原位', async () => {
    hoisted.api.updateJoinPolicy.mockRejectedValue(new Error('没有权限'))
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    fireEvent.click(await screen.findByTestId('group-policy-approval'))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('更新入群与可见性设置失败', '没有权限'))
    expect(screen.getByTestId('group-policy-approval')).toHaveAttribute('aria-checked', 'true')
  })

  it('成员菜单：设为管理员 / 取消管理员 / 移出群聊（要确认）', async () => {
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    await screen.findByTestId('group-member-carol')

    fireEvent.click(await openMemberMenu('carol', '设为管理员'))
    await waitFor(() => expect(hoisted.api.setAdmin).toHaveBeenCalledWith('hiking', 'carol'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '已设为管理员'))

    fireEvent.click(await openMemberMenu('bob', '取消管理员'))
    await waitFor(() => expect(hoisted.api.removeAdmin).toHaveBeenCalledWith('hiking', 'bob'))

    fireEvent.click(await openMemberMenu('carol', '移出群聊'))
    const alert = await screen.findByRole('alertdialog')
    expect(within(alert).getByText('确定要将 CAROL 移出群聊吗？')).toBeInTheDocument()
    fireEvent.click(within(alert).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(hoisted.api.removeMember).not.toHaveBeenCalled()

    fireEvent.click(await openMemberMenu('carol', '移出群聊'))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认' }))
    await waitFor(() => expect(hoisted.api.removeMember).toHaveBeenCalledWith('hiking', 'carol'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenLastCalledWith('成功', '成员已移除'))
  })

  it('转让群主：确认后 transferOwner', async () => {
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    await screen.findByTestId('group-member-bob')

    fireEvent.click(await openMemberMenu('bob', '转让群主'))
    const alert = await screen.findByRole('alertdialog')
    expect(within(alert).getByText('确定要将群主转让给 BOB 吗？转让后您将变为普通成员，此操作无法撤销。')).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: '确认' })).toHaveAttribute('data-destructive', 'true')
    fireEvent.click(within(alert).getByRole('button', { name: '确认' }))
    await waitFor(() => expect(hoisted.api.transferOwner).toHaveBeenCalledWith('hiking', 'bob'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '群主已转让'))
    await waitFor(() => expect(hoisted.api.getMembers).toHaveBeenCalledTimes(2))
  })

  it('禁言：菜单 → 时长 Sheet（预设 / 自定义）→ muteMember；已禁言的成员菜单变成「解除禁言」', async () => {
    hoisted.api.getMembers.mockResolvedValue({ members: [...MEMBERS, member('muted-guy', 'member', { muted_until: '2999-01-01T00:00:00Z' })], total: 5 })
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    const mutedRow = await screen.findByTestId('group-member-muted-guy')
    expect(mutedRow.querySelector('.hig-detail-muted-icon')).toBeInTheDocument()

    fireEvent.click(await openMemberMenu('carol', '禁言'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: '禁言 CAROL' })).toBeInTheDocument()
    expect(within(dialog).getByTestId('group-mute-duration')).toHaveValue(60)
    fireEvent.click(within(dialog).getByTestId('group-mute-preset-1440'))
    fireEvent.click(within(dialog).getByTestId('group-mute-submit'))
    await waitFor(() => expect(hoisted.api.muteMember).toHaveBeenCalledWith('hiking', 'carol', 1440))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '已禁言 1440 分钟'))

    // 再开一次：自定义时长（非法输入按 1 分钟计）
    fireEvent.click(await openMemberMenu('carol', '禁言'))
    fireEvent.change(await screen.findByTestId('group-mute-duration'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByTestId('group-mute-submit'))
    await waitFor(() => expect(hoisted.api.muteMember).toHaveBeenLastCalledWith('hiking', 'carol', 1))

    fireEvent.click(await openMemberMenu('muted-guy', '解除禁言'))
    await waitFor(() => expect(hoisted.api.unmuteMember).toHaveBeenCalledWith('hiking', 'muted-guy'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenLastCalledWith('成功', '已解除禁言'))
  })

  it('邀请成员：按用户 ID 去重后批量邀请，结果 toast', async () => {
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    fireEvent.click(await screen.findByTestId('group-invite-open'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByTestId('group-invite-user-ids'), { target: { value: 'zed, zed annie' } })
    fireEvent.click(within(dialog).getByTestId('group-invite-submit'))
    await waitFor(() => expect(hoisted.api.inviteMembers).toHaveBeenCalledWith('hiking', ['zed', 'annie']))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('公告：发布 → createNotice；置顶开关 → updateNotice；菜单删除要确认', async () => {
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    await screen.findByTestId('group-notice-n1')

    fireEvent.click(screen.getByTestId('group-notice-pin-n1'))
    await waitFor(() => expect(hoisted.api.updateNotice).toHaveBeenCalledWith('hiking', 'n1', { is_pinned: false }))

    fireEvent.click(screen.getByTestId('group-notice-menu-n1'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '删除' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认' }))
    await waitFor(() => expect(hoisted.api.deleteNotice).toHaveBeenCalledWith('hiking', 'n1'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenLastCalledWith('成功', '公告已删除'))

    fireEvent.click(screen.getByTestId('group-notice-create'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByTestId('group-notice-title'), { target: { value: '周五露营' } })
    fireEvent.change(within(dialog).getByTestId('group-notice-content'), { target: { value: '带帐篷' } })
    fireEvent.click(within(dialog).getByTestId('group-notice-pin'))
    fireEvent.click(within(dialog).getByTestId('group-notice-submit'))
    await waitFor(() => expect(hoisted.api.createNotice).toHaveBeenCalledWith('hiking', { title: '周五露营', content: '带帐篷', is_pinned: true }))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '公告已发布'))
  })

  it('入群申请：同意 / 拒绝调用对应接口，行移除，同意后刷新成员', async () => {
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    await screen.findByTestId('group-request-rq1')

    fireEvent.click(screen.getByTestId('group-request-approve-rq1'))
    // 处理期间两颗按钮都禁用
    expect(screen.getByTestId('group-request-reject-rq1')).toBeDisabled()
    await waitFor(() => expect(hoisted.api.approveJoinRequest).toHaveBeenCalledWith('hiking', 'rq1'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('成功', '已通过入群申请'))
    await waitFor(() => expect(screen.queryByTestId('group-request-rq1')).not.toBeInTheDocument())
    expect(hoisted.api.getMembers).toHaveBeenCalledTimes(2)
    expect(hoisted.api.getGroupDetail).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByTestId('group-request-reject-rq2'))
    await waitFor(() => expect(hoisted.api.rejectJoinRequest).toHaveBeenCalledWith('hiking', 'rq2'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenLastCalledWith('成功', '已拒绝入群申请'))
    await waitFor(() => expect(screen.queryByTestId('group-request-rq2')).not.toBeInTheDocument())
    expect(screen.getByText('暂无入群申请')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('group-requests-refresh'))
    await waitFor(() => expect(hoisted.api.getJoinRequests).toHaveBeenCalledTimes(2))
  })

  it('入群申请 403：提示无权操作', async () => {
    hoisted.api.approveJoinRequest.mockRejectedValue(new ApiError('无权', { status: 403, endpoint: '/api/groups/hiking/join-requests/rq1/approve' }))
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    fireEvent.click(await screen.findByTestId('group-request-approve-rq1'))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('错误', '无权操作：本群未开放管理员审批，仅群主可处理入群申请'))
  })

  it('退出群聊：确认 → leaveGroup → 刷新我的群 → 回到联系人页；解散同理（仅群主）', async () => {
    const router = renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    await screen.findByTestId('group-leave')

    fireEvent.click(screen.getByTestId('group-leave'))
    const alert = await screen.findByRole('alertdialog')
    expect(within(alert).getByText('确认退出群聊？')).toBeInTheDocument()
    fireEvent.click(within(alert).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(hoisted.api.leaveGroup).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('group-leave'))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认退出' }))
    await waitFor(() => expect(hoisted.api.leaveGroup).toHaveBeenCalledWith('hiking'))
    await waitFor(() => expect(actions.loadMyGroups).toHaveBeenCalled())
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('已退出群聊', undefined))
    expect(locationOf(router)).toBe('/app/contacts')

    cleanup()
    const router2 = renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    fireEvent.click(await screen.findByTestId('group-disband'))
    const alert2 = await screen.findByRole('alertdialog')
    expect(within(alert2).getByText('此操作无法撤销，所有成员将被移出群聊。')).toBeInTheDocument()
    fireEvent.click(within(alert2).getByRole('button', { name: '确认解散' }))
    await waitFor(() => expect(hoisted.api.disbandGroup).toHaveBeenCalledWith('hiking'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenLastCalledWith('群聊已解散', undefined))
    expect(locationOf(router2)).toBe('/app/contacts')
  })

  it('解散失败：toast 标题用「解散群聊失败」，留在页面', async () => {
    const router = renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    hoisted.api.disbandGroup.mockRejectedValue(new Error('boom'))
    fireEvent.click(await screen.findByTestId('group-disband'))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认解散' }))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('解散群聊失败', 'boom'))
    expect(locationOf(router)).toBe('/app/contacts/groups/hiking')
  })
})

describe('GroupManagePage · 管理员 / 普通成员', () => {
  it('管理员：没有入群与可见性、没有解散、不能设 / 撤管理员和转让；admin_can_approve 关闭时看不到入群申请', async () => {
    signIn('bob')
    hoisted.api.getGroupDetail.mockResolvedValue({ ...GROUP, admin_can_approve: false })
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    await screen.findByTestId('group-member-alice')

    expect(screen.queryByTestId('group-detail-policy')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-disband')).not.toBeInTheDocument()
    expect(screen.getByTestId('group-leave')).toBeInTheDocument()
    expect(screen.queryByTestId('group-detail-requests')).not.toBeInTheDocument()
    expect(hoisted.api.getJoinRequests).not.toHaveBeenCalled()
    // 管理员能邀请、发公告、换头像
    expect(screen.getByTestId('group-invite-open')).toBeInTheDocument()
    expect(screen.getByTestId('group-notice-create')).toBeInTheDocument()
    expect(screen.getByTestId('group-avatar-button')).toBeInTheDocument()
    // 管理员不能动管理员，更不能动群主
    expect(screen.queryByTestId('group-member-menu-alice')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-member-menu-bob')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-member-menu-carol')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('group-member-menu-carol'))
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['禁言', '移出群聊'])

    // admin_can_approve 打开后，管理员也能审申请
    cleanup()
    hoisted.api.getGroupDetail.mockResolvedValue(GROUP)
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    // 分区先出现（身份已确定），申请行要等接口回来
    expect(await screen.findByTestId('group-request-rq1', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('普通成员：没有邀请 / 公告发布 / 头像上传，公告只读（置顶显示徽标），没有操作菜单，可以退出', async () => {
    signIn('carol')
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    await screen.findByTestId('group-notice-n1')

    expect(screen.queryByTestId('group-invite-open')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-notice-create')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-avatar-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-notice-pin-n1')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-detail-policy')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-notice-n1')).toHaveTextContent('置顶')
    expect(screen.queryAllByTestId(/^group-member-menu-/)).toHaveLength(0)
    expect(screen.getByTestId('group-leave')).toBeInTheDocument()
    expect(screen.queryByTestId('group-disband')).not.toBeInTheDocument()
    // 群名称行不可点
    expect(screen.getByTestId('group-detail-name-row')).not.toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByTestId('group-detail-name-row'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('GroupManagePage · 加载态', () => {
  it('群资料拉取失败：空态 + 重试；重试成功后进入页面', async () => {
    hoisted.api.getGroupDetail.mockRejectedValueOnce(new Error('群不存在'))
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    expect(await screen.findByText('群不存在')).toBeInTheDocument()
    expect(screen.getByText('加载群信息失败')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByTestId('group-detail-name')).toHaveTextContent('周末徒步群')
  })

  it('成员 / 公告各自拉取失败：分区内提示 + 重试，不影响其它分区', async () => {
    hoisted.api.getMembers.mockRejectedValueOnce(new Error('成员挂了'))
    hoisted.api.getNotices.mockRejectedValueOnce(new Error('公告挂了'))
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    expect(await screen.findByText('成员挂了')).toBeInTheDocument()
    expect(screen.getByText('公告挂了')).toBeInTheDocument()
    expect(screen.getByTestId('group-detail-name')).toHaveTextContent('周末徒步群')
    // 成员没加载出来就不知道自己是谁 → 不拉入群申请
    expect(hoisted.api.getJoinRequests).not.toHaveBeenCalled()

    fireEvent.click(within(screen.getByTestId('group-detail-members')).getByRole('button', { name: '重试' }))
    expect(await screen.findByTestId('group-member-alice')).toBeInTheDocument()
    // 成员回来后身份明确，入群申请随之加载
    expect(await screen.findByTestId('group-request-rq1')).toBeInTheDocument()
  })

  it('入群申请拉取失败：分区内提示 + 重试', async () => {
    hoisted.api.getJoinRequests.mockRejectedValueOnce(new Error('申请挂了'))
    renderAt('/app/contacts/groups/hiking', <GroupManagePage groupId="hiking" />)
    expect(await screen.findByText('申请挂了')).toBeInTheDocument()
    expect(screen.getByText('加载入群申请失败')).toBeInTheDocument()
    fireEvent.click(within(screen.getByTestId('group-detail-requests')).getByRole('button', { name: '重试' }))
    expect(await screen.findByTestId('group-request-rq1')).toBeInTheDocument()
  })
})
