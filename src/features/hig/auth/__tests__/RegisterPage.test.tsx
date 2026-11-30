import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { usePathname } from '@/lib/navigation'
import { useAuthStore } from '@/features/auth/store/authStore'
import RegisterPage, { passwordStrength } from '../RegisterPage'

// toast 只挂在 UiRoot 里，页面测试看不到 DOM；物住 hook 级 API 断言调用。
const mockToast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() }
vi.mock('@/features/hig/framework/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hig/framework/toast')>()),
  useUiToast: () => mockToast,
}))

/**
 * /app/register（HIG 版）：字段与校验对齐旧版 RegisterForm（用户 ID ≥3、昵称必填、邮箱格式、密码 6–100、两次一致、勾选条款），
 * 成功后 register → 自动 login → /app/chat。
 */

function PathProbe() {
  return <span data-testid="path">{usePathname()}</span>
}

const renderRegister = () => {
  const router = createMemoryRouter(
    [
      {
        path: '/app/register',
        element: (
          <>
            <PathProbe />
            <RegisterPage />
          </>
        ),
      },
      { path: '/app/login', element: <PathProbe /> },
      { path: '/app/chat', element: <PathProbe /> },
    ],
    { initialEntries: ['/app/register'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const fill = (values: Partial<Record<'userId' | 'nickname' | 'email' | 'password' | 'confirmPassword', string>>) => {
  const labels = { userId: '用户 ID', nickname: '昵称', email: '邮箱', password: '密码', confirmPassword: '确认密码' } as const
  for (const [key, value] of Object.entries(values) as Array<[keyof typeof labels, string]>) {
    fireEvent.change(screen.getByLabelText(labels[key]), { target: { value } })
  }
}

const agree = () => fireEvent.click(screen.getByRole('checkbox', { name: /我已阅读并同意/ }))

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null, signedOutByUser: false })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('RegisterPage', () => {
  it('passwordStrength 与旧版评分一致', () => {
    expect(passwordStrength('abc')).toBe(1)
    expect(passwordStrength('abcdefgh')).toBe(2)
    expect(passwordStrength('Abcdef12!')).toBe(3)
    expect(passwordStrength('Abcdef12')).toBe(3)
    expect(passwordStrength('Abcdef1')).toBe(2)
  })

  it('空表单提交时显示全部校验错误，且不调用 register', async () => {
    const register = vi.spyOn(useAuthStore.getState(), 'register')
    renderRegister()

    await fireEvent.click(screen.getByRole('button', { name: '创建账户' }))

    expect(await screen.findByText('用户 ID 至少需要 3 个字符')).toBeInTheDocument()
    expect(screen.getByText('请填写昵称')).toBeInTheDocument()
    expect(screen.getByText('请输入有效的邮箱地址')).toBeInTheDocument()
    expect(screen.getByText('密码长度需为 6–100 个字符')).toBeInTheDocument()
    expect(screen.getByText('请先阅读并同意服务条款和隐私政策')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it('两次密码不一致时提示不匹配', async () => {
    vi.spyOn(useAuthStore.getState(), 'register')
    renderRegister()

    fill({ userId: 'bob', nickname: 'Bob', email: 'bob@example.com', password: 'secret123', confirmPassword: 'secret124' })
    agree()
    await fireEvent.click(screen.getByRole('button', { name: '创建账户' }))

    expect(await screen.findByText('密码不匹配')).toBeInTheDocument()
  })

  it('校验通过后 register 再自动 login，并跳到 /app/chat', async () => {
    const register = vi.spyOn(useAuthStore.getState(), 'register').mockResolvedValue(undefined)
    const login = vi.spyOn(useAuthStore.getState(), 'login').mockResolvedValue(undefined)
    renderRegister()

    fill({ userId: ' bob ', nickname: 'Bob', email: 'bob@example.com', password: 'secret123', confirmPassword: 'secret123' })
    agree()
    await fireEvent.click(screen.getByRole('button', { name: '创建账户' }))

    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({ user_id: 'bob', nickname: 'Bob', email: 'bob@example.com', password: 'secret123' }),
    )
    await waitFor(() => expect(login).toHaveBeenCalledWith({ user_id: 'bob', password: 'secret123' }))
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/chat'))
  })

  it('register 抛错时在卡片内用红字展示错误', async () => {
    vi.spyOn(useAuthStore.getState(), 'register').mockRejectedValue(new Error('用户 ID 已被占用'))
    renderRegister()

    fill({ userId: 'alice', nickname: 'Alice', email: 'alice@example.com', password: 'secret123', confirmPassword: 'secret123' })
    agree()
    await fireEvent.click(screen.getByRole('button', { name: '创建账户' }))

    expect(await screen.findByText('用户 ID 已被占用')).toBeInTheDocument()
    expect(screen.getByTestId('path')).toHaveTextContent('/app/register')
  })

  it('注册成功但自动登录失败：提示「请登录」并跳到登录页', async () => {
    mockToast.success.mockReset()
    vi.spyOn(useAuthStore.getState(), 'register').mockResolvedValue(undefined)
    vi.spyOn(useAuthStore.getState(), 'login').mockRejectedValue(new Error('自动登录失败'))
    renderRegister()

    fill({ userId: 'bob', nickname: 'Bob', email: 'bob@example.com', password: 'secret123', confirmPassword: 'secret123' })
    agree()
    await fireEvent.click(screen.getByRole('button', { name: '创建账户' }))

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/login'))
    expect(mockToast.success).toHaveBeenCalledWith('注册成功，请登录')
  })

  it('密码与确认密码各有独立的显示/隐藏开关', async () => {
    renderRegister()

    const password = screen.getByLabelText('密码') as HTMLInputElement
    const confirm = screen.getByLabelText('确认密码') as HTMLInputElement
    expect(password.type).toBe('password')
    expect(confirm.type).toBe('password')

    const toggles = screen.getAllByRole('button', { name: '显示密码' })
    expect(toggles).toHaveLength(2)
    fireEvent.click(toggles[1])
    expect(confirm.type).toBe('text')
    expect(password.type).toBe('password')
    expect(screen.getAllByRole('button', { name: '隐藏密码' })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: '显示密码' }))
    expect(password.type).toBe('text')
    expect(screen.getAllByRole('button', { name: '隐藏密码' })).toHaveLength(2)
  })

  it('卡片下方的链接去登录页', async () => {
    renderRegister()

    // 「已有账户，去登录」本身就带引导语，前面不再重复一句「已有账户？」
    expect(screen.getAllByText(/已有账户/)).toHaveLength(1)
    await fireEvent.click(screen.getByRole('button', { name: '已有账户，去登录' }))

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/login'))
  })
})
