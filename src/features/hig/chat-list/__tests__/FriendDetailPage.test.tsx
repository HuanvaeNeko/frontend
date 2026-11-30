import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Friend } from '@/features/chat/api/friends'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import type { PublicProfileResponse } from '@/features/profile/api/profile'
import { FriendDetailPage } from '../FriendDetailPage'
import { renderAt } from './testUtils'

const hoisted = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  getPublicProfile: vi.fn(),
}))

vi.mock('@/features/hig/framework', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hig/framework')>()),
  useUiToast: () => hoisted.toast,
}))

vi.mock('@/features/profile/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/profile/api/profile')>()),
  profileApi: {
    ...(await importOriginal<typeof import('@/features/profile/api/profile')>()).profileApi,
    getPublicProfile: hoisted.getPublicProfile,
  },
}))

const BOB: Friend = {
  friend_id: 'bob',
  friend_nickname: 'Bob',
  friend_avatar_url: null,
  add_time: '2026-01-01T00:00:00Z',
  approve_reason: null,
  friend_remark: '老鲍',
  is_blacklisted: false,
  is_special_care: false,
}
const CAROL: Friend = { ...BOB, friend_id: 'carol', friend_nickname: 'Carol', friend_remark: null, is_blacklisted: true }
const PROFILE: PublicProfileResponse = {
  user_id: 'bob',
  user_nickname: 'Bob',
  user_signature: '骑车的人',
  user_avatar_url: null,
  background_url: null,
  gender: null,
  birthday: null,
  region: '上海',
  created_at: '2025-01-01T00:00:00Z',
}

const actions = {
  setRemark: vi.fn(),
  addBlacklist: vi.fn(),
  removeBlacklist: vi.fn(),
  removeFriend: vi.fn(),
  clearError: vi.fn(),
}

beforeEach(() => {
  Object.values(hoisted.toast).forEach((fn) => fn.mockReset())
  hoisted.getPublicProfile.mockReset().mockResolvedValue(PROFILE)
  Object.values(actions).forEach((fn) => fn.mockReset().mockResolvedValue(undefined))
  useFriendsStore.setState({ friends: [BOB, CAROL], error: null, ...actions })
})

describe('FriendDetailPage（HIG 好友资料页）', () => {
  it('手机布局的返回键回联系人「好友」分区（push，不走 history.back：深链 / 刷新时历史里没有列表）', async () => {
    stubViewport(390)
    const router = renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    fireEvent.click(screen.getByTestId('friend-detail-back'))
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/app/contacts?tab=friends'))
    vi.unstubAllGlobals()
  })

  it('渲染公开资料：备注名优先、@id、签名、昵称（有备注时才显示）、地区、成为好友时间', async () => {
    renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)

    // 资料回来前先用好友关系里的名字，不白屏
    expect(screen.getByTestId('friend-detail-name')).toHaveTextContent('老鲍')
    expect(screen.getByText('@bob')).toBeInTheDocument()

    const profile = await screen.findByTestId('friend-detail-profile')
    expect(await within(profile).findByText('骑车的人')).toBeInTheDocument()
    expect(within(profile).getByText('上海')).toBeInTheDocument()
    expect(within(profile).getByText('Bob')).toBeInTheDocument()
    expect(within(profile).getByText(new Date(BOB.add_time).toLocaleDateString())).toBeInTheDocument()
    expect(screen.getByTestId('friend-detail-remark')).toHaveTextContent('老鲍')
    expect(screen.queryByTestId('friend-detail-blocked')).not.toBeInTheDocument()
    expect(screen.queryByTestId('friend-detail-back')).not.toBeInTheDocument()
  })

  it('已拉黑的好友显示「已拉黑」徽标，按钮变成「取消拉黑」', async () => {
    renderAt('/app/contacts/friends/carol', <FriendDetailPage userId="carol" />)
    expect(await screen.findByTestId('friend-detail-blocked')).toHaveTextContent('已拉黑')
    expect(screen.getByTestId('friend-detail-block')).toHaveTextContent('取消拉黑')
  })

  it('修改备注：打开 Sheet → 输入 → 提交调用 setRemark 并关闭', async () => {
    renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    fireEvent.click(screen.getByTestId('friend-detail-edit-remark'))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('备注', { selector: 'h2' })).toBeInTheDocument()
    const input = within(dialog).getByTestId('friend-remark-input')
    expect(input).toHaveValue('老鲍')
    expect(input).toHaveAttribute('maxlength', '30')

    fireEvent.change(input, { target: { value: '鲍工' } })
    fireEvent.click(within(dialog).getByTestId('friend-remark-submit'))
    await waitFor(() => expect(actions.setRemark).toHaveBeenCalledWith('bob', '鲍工'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('备注', '鲍工'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('拉黑要先确认；取消拉黑不用确认', async () => {
    renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    fireEvent.click(screen.getByTestId('friend-detail-block'))

    const alert = await screen.findByRole('alertdialog')
    expect(within(alert).getByText('拉黑后你们互相收不到对方的消息，好友关系保留。确定拉黑？')).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: '拉黑' })).toHaveAttribute('data-destructive', 'true')
    expect(actions.addBlacklist).not.toHaveBeenCalled()

    fireEvent.click(within(alert).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(actions.addBlacklist).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('friend-detail-block'))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '拉黑' }))
    await waitFor(() => expect(actions.addBlacklist).toHaveBeenCalledWith('bob'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('拉黑'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()

    cleanup()
    renderAt('/app/contacts/friends/carol', <FriendDetailPage userId="carol" />)
    fireEvent.click(await screen.findByTestId('friend-detail-block'))
    await waitFor(() => expect(actions.removeBlacklist).toHaveBeenCalledWith('carol'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('取消拉黑'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('拉黑失败：toast 报错', async () => {
    actions.addBlacklist.mockRejectedValue(new Error('服务器开小差'))
    renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    fireEvent.click(screen.getByTestId('friend-detail-block'))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '拉黑' }))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('操作失败', '服务器开小差'))
  })

  it('删除好友：警告框确认 → removeFriend → 回到联系人页', async () => {
    const router = renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    fireEvent.click(screen.getByTestId('friend-detail-remove'))

    const alert = await screen.findByRole('alertdialog')
    expect(within(alert).getByText('确定要删除好友 老鲍 吗？删除后将无法互相发送消息。')).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: '删除好友' })).toHaveAttribute('data-destructive', 'true')

    fireEvent.click(within(alert).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(actions.removeFriend).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('friend-detail-remove'))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '删除好友' }))
    await waitFor(() => expect(actions.removeFriend).toHaveBeenCalledWith('bob'))
    await waitFor(() => expect(hoisted.toast.success).toHaveBeenCalledWith('已删除', '老鲍 已从好友列表移除'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/contacts'))
  })

  it('删除失败：toast 报错、清掉 store 的 error、留在资料页', async () => {
    const router = renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    actions.removeFriend.mockRejectedValue(new Error('network down'))
    fireEvent.click(screen.getByTestId('friend-detail-remove'))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '删除好友' }))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('删除好友失败', 'network down'))
    await waitFor(() => expect(actions.clearError).toHaveBeenCalled())
    expect(router.state.location.pathname).toBe('/app/contacts/friends/bob')
  })

  it('发消息跳到 /app/chat/f-<id>', async () => {
    const router = renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    fireEvent.click(screen.getByTestId('friend-detail-message'))
    expect(router.state.location.pathname).toBe('/app/chat/f-bob')
  })

  it('资料拉取失败：显示提示但好友关系的信息还在', async () => {
    hoisted.getPublicProfile.mockRejectedValue(new Error('404'))
    renderAt('/app/contacts/friends/bob', <FriendDetailPage userId="bob" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('资料加载失败: 404')
    expect(screen.getByTestId('friend-detail-name')).toHaveTextContent('老鲍')
    expect(screen.getByTestId('friend-detail-message')).toBeInTheDocument()
  })

  it('不是好友的 userId：资料回来前显示加载态，之后只显示公开资料和「不是你的好友」', async () => {
    useFriendsStore.setState({ friends: [] })
    let resolveProfile: (p: PublicProfileResponse) => void = () => {}
    hoisted.getPublicProfile.mockReturnValue(new Promise<PublicProfileResponse>((resolve) => (resolveProfile = resolve)))
    renderAt('/app/contacts/friends/dave', <FriendDetailPage userId="dave" />)

    expect(screen.getByText('加载中...')).toBeInTheDocument()
    expect(screen.queryByTestId('friend-detail')).not.toBeInTheDocument()

    resolveProfile({ ...PROFILE, user_id: 'dave', user_nickname: 'Dave', region: null })
    expect(await screen.findByTestId('friend-detail-name')).toHaveTextContent('Dave')
    expect(screen.getByText('不是你的好友')).toBeInTheDocument()
    expect(screen.queryByTestId('friend-detail-message')).not.toBeInTheDocument()
    expect(screen.queryByTestId('friend-detail-remark')).not.toBeInTheDocument()
  })
})
