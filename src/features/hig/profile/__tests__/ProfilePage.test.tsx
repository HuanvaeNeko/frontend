import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { usePathname } from '@/lib/navigation'
import { ApiError } from '@/lib/apiEnvelope'
import { PASSWORD_LIMITS } from '@/lib/passwordRules'
import { useAuthStore } from '@/features/auth/store/authStore'
import { type UserProfile, profileApi } from '@/features/profile/api/profile'
import { useProfileStore } from '@/features/profile/store/profileStore'
import ProfilePage, { draftFromProfile, pickEdits, validateDraft } from '../ProfilePage'

/**
 * /app/profile（HIG 版）：资料卡（大头像 / 昵称 / 签名 / 管理员徽章）+ 分组卡片内行内编辑（只提交有变化的字段）
 * + 修改密码 Sheet。头像走 profileApi.uploadAvatar。
 */

// toast 只挂在 UiRoot 里，页面测试看不到 DOM；直接物住 hook 级 API 断言调用。
const mockToast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('@/features/hig/framework/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hig/framework/toast')>()),
  useUiToast: () => mockToast,
}))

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
  mockToast.show.mockReset()
  mockToast.success.mockReset()
  mockToast.error.mockReset()
  mockToast.info.mockReset()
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
    // 注册时间与最后更新各一行
    expect(within(details).getByText('注册时间')).toBeInTheDocument()
    expect(within(details).getByText('最后更新')).toBeInTheDocument()
    expect(within(details).getAllByText('2024-05-06')).toHaveLength(2)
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
    expect(mockToast.success).toHaveBeenCalledWith('头像已更新')
    expect(mockToast.error).not.toHaveBeenCalled()
  })

  it('头像上传成功但随后刷新资料失败：仍按成功处理，不报上传失败', async () => {
    const uploadAvatar = vi.spyOn(profileApi, 'uploadAvatar').mockResolvedValue({ file_url: '/uploads/a.png', file_key: 'avatars/a.png' })
    const loadProfile = vi.spyOn(useProfileStore.getState(), 'loadProfile').mockRejectedValue(new Error('GET 500'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderProfile()

    const input = screen.getByTestId('profile-avatar-input')
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    await fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => expect(uploadAvatar).toHaveBeenCalledWith(file))
    await waitFor(() => expect(loadProfile).toHaveBeenCalled())
    expect(useProfileStore.getState().profile?.user_avatar_url).toBe('/uploads/a.png')
    expect(mockToast.success).toHaveBeenCalledWith('头像已更新')
    expect(mockToast.error).not.toHaveBeenCalled()
    await waitFor(() => expect(consoleError).toHaveBeenCalled())
    // 上传结束后头像按钮不再处于上传中
    expect(screen.getByRole('button', { name: '点击头像更换' })).toBeEnabled()
  })

  it('头像上传失败时报上传失败', async () => {
    vi.spyOn(profileApi, 'uploadAvatar').mockRejectedValue(new Error('文件太大'))
    renderProfile()

    const input = screen.getByTestId('profile-avatar-input')
    await fireEvent.change(input, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })

    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('上传失败', '文件太大'))
    expect(mockToast.success).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '点击头像更换' })).toBeEnabled()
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

  it('修改密码的长度限制来自 PASSWORD_LIMITS，超长走 newTooLong', async () => {
    expect(PASSWORD_LIMITS).toEqual({ oldMin: 6, newMin: 6, newMax: 100 })
    const changePassword = vi.spyOn(profileApi, 'changePassword').mockResolvedValue(undefined)
    renderProfile()

    await fireEvent.click(screen.getByRole('button', { name: /^修改密码/ }))
    const dialog = await screen.findByRole('dialog', { name: '修改密码' })
    // 长度提示文案里的数字也来自 PASSWORD_LIMITS（真实 i18n："新密码长度 6-100 位"）
    expect(within(dialog).getByText(`新密码长度 ${PASSWORD_LIMITS.newMin}-${PASSWORD_LIMITS.newMax} 位`)).toBeInTheDocument()
    const tooLong = 'x'.repeat(PASSWORD_LIMITS.newMax + 1)
    fireEvent.change(within(dialog).getByLabelText('新密码'), { target: { value: tooLong } })
    fireEvent.change(within(dialog).getByLabelText('确认新密码'), { target: { value: tooLong } })
    await fireEvent.click(within(dialog).getByRole('button', { name: '保存修改' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('新密码最多 100 个字符')
    expect(changePassword).not.toHaveBeenCalled()

    // 恰好到上限则放行
    const atMax = 'x'.repeat(PASSWORD_LIMITS.newMax)
    fireEvent.change(within(dialog).getByLabelText('新密码'), { target: { value: atMax } })
    fireEvent.change(within(dialog).getByLabelText('确认新密码'), { target: { value: atMax } })
    fireEvent.change(within(dialog).getByLabelText('旧密码'), { target: { value: 'old-pass' } })
    await fireEvent.click(within(dialog).getByRole('button', { name: '保存修改' }))
    await waitFor(() => expect(changePassword).toHaveBeenCalledWith({ old_password: 'old-pass', new_password: atMax }))
  })

  it('修改密码返回 401 时提示旧密码不正确', async () => {
    vi.spyOn(profileApi, 'changePassword').mockRejectedValue(new ApiError('Unauthorized', { status: 401, endpoint: 'PUT /api/profile/password' }))
    renderProfile()

    await fireEvent.click(screen.getByRole('button', { name: /^修改密码/ }))
    const dialog = await screen.findByRole('dialog', { name: '修改密码' })
    fireEvent.change(within(dialog).getByLabelText('旧密码'), { target: { value: 'wrong' } })
    fireEvent.change(within(dialog).getByLabelText('新密码'), { target: { value: 'secret123' } })
    fireEvent.change(within(dialog).getByLabelText('确认新密码'), { target: { value: 'secret123' } })
    await fireEvent.click(within(dialog).getByRole('button', { name: '保存修改' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('旧密码不正确')
    expect(mockToast.success).not.toHaveBeenCalled()
  })

  it('新密码与确认密码各有独立的显示/隐藏开关', async () => {
    renderProfile()

    await fireEvent.click(screen.getByRole('button', { name: /^修改密码/ }))
    const dialog = await screen.findByRole('dialog', { name: '修改密码' })
    const newPassword = within(dialog).getByLabelText('新密码')
    const confirm = within(dialog).getByLabelText('确认新密码')
    expect(newPassword).toHaveAttribute('type', 'password')
    expect(confirm).toHaveAttribute('type', 'password')

    const toggles = within(dialog).getAllByRole('button', { name: '显示密码' })
    expect(toggles).toHaveLength(2)
    fireEvent.click(toggles[0])
    expect(newPassword).toHaveAttribute('type', 'text')
    expect(confirm).toHaveAttribute('type', 'password')
    expect(within(dialog).getByRole('button', { name: '隐藏密码' })).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '显示密码' }))
    expect(confirm).toHaveAttribute('type', 'text')
    expect(within(dialog).getAllByRole('button', { name: '隐藏密码' })).toHaveLength(2)
  })

  it('没有资料且加载失败时显示错误与重试', () => {
    useProfileStore.setState({ profile: null, isLoading: false, error: '加载个人资料失败' })
    renderProfile()

    expect(screen.getAllByText('加载个人资料失败').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
  })
})
