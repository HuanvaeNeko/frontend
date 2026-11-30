import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { usePathname } from '@/lib/navigation'
import { useAuthStore } from '@/features/auth/store/authStore'
import { type UserProfile, profileApi } from '@/features/profile/api/profile'
import { useProfileStore } from '@/features/profile/store/profileStore'
import ProfilePage, { draftFromProfile, pickEdits, validateDraft } from '../ProfilePage'

/**
 * /app/profile（HIG 版）：资料卡（大头像 / 昵称 / 签名 / 管理员徽章）+ 分组卡片内行内编辑（只提交有变化的字段）
 * + 修改密码 Sheet。头像走 profileApi.uploadAvatar。
 */

const profile: UserProfile = {
  user_id: 'alice',
  user_nickname: 'Alice',
  user_email: 'alice@example.com',
  user_signature: 'hello world',
  user_avatar_url: null,
  background_url: null,
  gender: 'female',
  birthday: '1999-01-02',
  region: '杭州',
  admin: 'true',
  allow_search: true,
  search_visible_by_id: true,
  friend_request_policy: 'auto_accept',
  group_invite_policy: 'auto_accept',
  created_at: '2024-05-06T07:08:09.000Z',
  updated_at: '2024-05-06T07:08:09.000Z',
}

const t = (key: string) => key

function PathProbe() {
  return <span data-testid="path">{usePathname()}</span>
}

const renderProfile = () => {
  const router = createMemoryRouter(
    [
      {
        path: '/app/profile',
        element: (
          <>
            <PathProbe />
            <ProfilePage />
          </>
        ),
      },
      { path: '/app/login', element: <PathProbe /> },
    ],
    { initialEntries: ['/app/profile'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ user: { user_id: 'alice', nickname: 'Alice' }, isAuthenticated: true, isRestoring: false, error: null, signedOutByUser: false })
  useProfileStore.setState({ profile, isLoading: false, error: null })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ProfilePage 纯函数', () => {
  it('draftFromProfile 把 null 拍平成空串', () => {
    expect(draftFromProfile(profile)).toEqual({ nickname: 'Alice', email: 'alice@example.com', signature: 'hello world', region: '杭州', birthday: '1999-01-02', gender: 'female' })
    expect(draftFromProfile(null)).toEqual({ nickname: '', email: '', signature: '', region: '', birthday: '', gender: '' })
  })

  it('validateDraft 复用 profile.validation.* 文案', () => {
    expect(validateDraft(draftFromProfile(profile), t)).toEqual({})
    expect(validateDraft({ ...draftFromProfile(profile), nickname: ' ', birthday: '1999/01/02', signature: 'x'.repeat(201) }, t)).toEqual({
      nickname: 'profile.validation.nicknameLength',
      birthday: 'profile.validation.birthdayFormat',
      signature: 'profile.validation.signatureTooLong',
    })
  })

  it('pickEdits 只挑出变化的字段，gender 不会被清空', () => {
    const draft = { ...draftFromProfile(profile), nickname: 'Alice', signature: 'new sig', gender: '' }
    expect(pickEdits(profile, draft)).toEqual({ signature: 'new sig' })
    expect(pickEdits(profile, { ...draft, gender: 'other', region: ' 上海 ' })).toEqual({ signature: 'new sig', region: '上海', gender: 'other' })
  })
})

describe('ProfilePage', () => {
  it('渲染头像、昵称、签名、管理员徽章与只读的账户信息', () => {
    renderProfile()

    expect(screen.getByRole('button', { name: '点击头像更换' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Alice' })).toBeInTheDocument()
    expect(screen.getAllByText('hello world').length).toBeGreaterThan(0)
    expect(screen.getByText('管理员')).toBeInTheDocument()
    const details = screen.getByTestId('profile-details')
    expect(details).toHaveTextContent('alice')
    expect(details).toHaveTextContent('alice@example.com')
    expect(details).toHaveTextContent('2024-05-06')
  })

  it('行内编辑字段预填当前资料，没有改动时保存按钮禁用', () => {
    renderProfile()

    expect(screen.getByLabelText('昵称')).toHaveValue('Alice')
    expect(screen.getByLabelText('个性签名')).toHaveValue('hello world')
    expect(screen.getByLabelText('地区')).toHaveValue('杭州')
    expect(screen.getByLabelText('生日')).toHaveValue('1999-01-02')
    expect(screen.getByRole('button', { name: '女' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存修改' })).toBeDisabled()
  })

  it('只提交改动过的字段，并调用 store.updateProfile', async () => {
    const updateProfile = vi.spyOn(useProfileStore.getState(), 'updateProfile').mockResolvedValue(undefined)
    renderProfile()

    fireEvent.change(screen.getByLabelText('个性签名'), { target: { value: 'updated sig' } })
    const save = screen.getByRole('button', { name: '保存修改' })
    await waitFor(() => expect(save).toBeEnabled())
    await fireEvent.click(save)

    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ signature: 'updated sig' }))
  })

  it('没有改动时保存不发请求', () => {
    const updateProfile = vi.spyOn(useProfileStore.getState(), 'updateProfile')
    renderProfile()

    expect(screen.getByRole('button', { name: '保存修改' })).toBeDisabled()
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('昵称清空时显示校验错误且不提交', () => {
    const updateProfile = vi.spyOn(useProfileStore.getState(), 'updateProfile').mockResolvedValue(undefined)
    renderProfile()

    fireEvent.change(screen.getByLabelText('昵称'), { target: { value: '' } })
    const save = screen.getByRole('button', { name: '保存修改' })
    fireEvent.click(save)

    expect(screen.getByRole('alert')).toHaveTextContent('昵称长度需为 1-50 个字符')
    expect(updateProfile).not.toHaveBeenCalled()
  })

  it('选择头像文件时走 profileApi.uploadAvatar 并刷新资料', async () => {
    const uploadAvatar = vi.spyOn(profileApi, 'uploadAvatar').mockResolvedValue({ file_url: '/uploads/a.png', file_key: 'avatars/a.png' })
    const loadProfile = vi.spyOn(useProfileStore.getState(), 'loadProfile').mockResolvedValue(undefined)
    renderProfile()

    const input = screen.getByTestId('profile-avatar-input')
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    await fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => expect(uploadAvatar).toHaveBeenCalledWith(file))
    await waitFor(() => expect(useProfileStore.getState().profile?.user_avatar_url).toBe('/uploads/a.png'))
    await waitFor(() => expect(loadProfile).toHaveBeenCalled())
  })

  it('点头像打开上传面板，里面有选择图片按钮', async () => {
    renderProfile()

    await fireEvent.click(screen.getByRole('button', { name: '点击头像更换' }))

    const dialog = await screen.findByRole('dialog', { name: '头像' })
    expect(within(dialog).getByRole('button', { name: '选择图片' })).toBeInTheDocument()
  })

  it('修改密码 Sheet 校验后调用 profileApi.changePassword', async () => {
    const changePassword = vi.spyOn(profileApi, 'changePassword').mockResolvedValue(undefined)
    renderProfile()

    await fireEvent.click(screen.getByRole('button', { name: /^修改密码/ }))
    const dialog = await screen.findByRole('dialog', { name: '修改密码' })
    await fireEvent.click(within(dialog).getByRole('button', { name: '保存修改' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('新密码至少 6 个字符')

    fireEvent.change(within(dialog).getByLabelText('旧密码'), { target: { value: 'old-pass' } })
    fireEvent.change(within(dialog).getByLabelText('新密码'), { target: { value: 'secret123' } })
    fireEvent.change(within(dialog).getByLabelText('确认新密码'), { target: { value: 'secret123' } })
    await fireEvent.click(within(dialog).getByRole('button', { name: '保存修改' }))

    await waitFor(() => expect(changePassword).toHaveBeenCalledWith({ old_password: 'old-pass', new_password: 'secret123' }))
  })

  it('没有资料且加载失败时显示错误与重试', () => {
    useProfileStore.setState({ profile: null, isLoading: false, error: '加载个人资料失败' })
    renderProfile()

    expect(screen.getAllByText('加载个人资料失败').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
  })
})
