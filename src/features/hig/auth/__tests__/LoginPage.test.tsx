import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { usePathname } from '@/lib/navigation'
import { useAuthStore } from '@/features/auth/store/authStore'
import LoginPage from '../LoginPage'

/**
 * /app/login（HIG 版）：提交走 `useAuthStore.login`，成功后跳到 `next`（只认 /app/ 前缀），
 * 否则回 /app/chat；已登录直接 <Navigate replace/>。
 */

function PathProbe() {
  return <span data-testid="path">{usePathname()}</span>
}

const renderLogin = (initialPath: string) => {
  const router = createMemoryRouter(
    [
      {
        path: '/app/login',
        element: (
          <>
            <PathProbe />
            <LoginPage />
          </>
        ),
      },
      { path: '/app/register', element: <PathProbe /> },
      { path: '/app/chat', element: <PathProbe /> },
      { path: '/app/settings/:section', element: <PathProbe /> },
      { path: '/app/chat', element: <PathProbe /> },
    ],
    { initialEntries: [initialPath] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const fillAndSubmit = async (userId: string, password: string) => {
  fireEvent.change(screen.getByLabelText('用户 ID'), { target: { value: userId } })
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: password } })
  await fireEvent.click(screen.getByRole('button', { name: '登录' }))
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ user: null, isAuthenticated: false, isRestoring: false, error: null, signedOutByUser: false })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('LoginPage', () => {
  it('未填账号/密码时不调用 login，并给出字段级错误', async () => {
    const login = vi.spyOn(useAuthStore.getState(), 'login')
    renderLogin('/app/login')

    await fireEvent.click(screen.getByRole('button', { name: '登录' }))

    // 两个字段的校验提示共用一行固定高度的报错位（出报错时卡片不跳）：先显示第一条，两个字段都标成无效
    expect(await screen.findByText('请输入用户 ID')).toBeInTheDocument()
    expect(screen.getByLabelText('密码')).toHaveAttribute('aria-invalid', 'true')
    expect(login).not.toHaveBeenCalled()
  })

  it('用账号密码调用 login，成功后跳到 /app/chat', async () => {
    const login = vi.spyOn(useAuthStore.getState(), 'login').mockResolvedValue(undefined)
    renderLogin('/app/login')

    await fillAndSubmit('alice', 'correct-horse')

    await waitFor(() => expect(login).toHaveBeenCalledWith({ user_id: 'alice', password: 'correct-horse' }))
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/chat'))
  })

  it('next 指向 /app/ 下的站内路径时登录后跳回该路径', async () => {
    vi.spyOn(useAuthStore.getState(), 'login').mockResolvedValue(undefined)
    renderLogin('/app/login?next=%2Fapp%2Fsettings%2Faccount')

    await fillAndSubmit('alice', 'correct-horse')

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/settings/account'))
  })

  it('next 不以 /app/ 开头时忽略，回退到 /app/chat', async () => {
    vi.spyOn(useAuthStore.getState(), 'login').mockResolvedValue(undefined)
    renderLogin('/app/login?next=https%3A%2F%2Fevil.example%2F')

    await fillAndSubmit('alice', 'correct-horse')

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/chat'))
  })

  it('login 抛错时在卡片内用红字展示错误，不跳转', async () => {
    vi.spyOn(useAuthStore.getState(), 'login').mockRejectedValue(new Error('用户名或密码错误'))
    renderLogin('/app/login')

    await fillAndSubmit('alice', 'wrong')

    expect(await screen.findByText('用户名或密码错误')).toBeInTheDocument()
    expect(screen.getByTestId('path')).toHaveTextContent('/app/login')
  })

  it('已登录时直接重定向到 next', async () => {
    useAuthStore.setState({ isAuthenticated: true, user: { user_id: 'alice' }, isRestoring: false })
    renderLogin('/app/login?next=%2Fapp%2Fchat')

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/chat'))
  })

  it('密码框可以切换显示/隐藏', () => {
    renderLogin('/app/login')
    const input = screen.getByLabelText('密码') as HTMLInputElement
    expect(input.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: '显示密码' }))
    expect((screen.getByLabelText('密码') as HTMLInputElement).type).toBe('text')
  })

  it('忘记密码的提示由 aria-expanded / aria-controls 关联到按钮', async () => {
    renderLogin('/app/login')

    const trigger = screen.getByRole('button', { name: '忘记密码？' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveAttribute('aria-controls', 'login-forgot-hint')
    expect(screen.queryByText(/暂不支持在线找回密码/)).not.toBeInTheDocument()

    fireEvent.click(trigger)
    const hint = await screen.findByText(/暂不支持在线找回密码/)
    expect(hint).toHaveAttribute('id', 'login-forgot-hint')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/暂不支持在线找回密码/)).not.toBeInTheDocument()
  })

  it('记住账号：只在登录成功后才写入 localStorage；登录失败不改写已记住的 ID', async () => {
    const login = vi.spyOn(useAuthStore.getState(), 'login')
    login.mockRejectedValueOnce(new Error('用户名或密码错误'))
    localStorage.setItem('huanvae-remember-user_id', 'bob')
    renderLogin('/app/login')

    // 记住账号默认开启（因为之前记住了 bob）；这次用 alice 登录失败
    expect(screen.getByRole('switch', { name: '记住账号' })).toHaveAttribute('aria-checked', 'true')
    await fillAndSubmit('alice', 'wrong')
    expect(await screen.findByText('用户名或密码错误')).toBeInTheDocument()
    expect(localStorage.getItem('huanvae-remember-user_id')).toBe('bob')

    // 成功后才写入新 ID
    login.mockResolvedValueOnce(undefined)
    await fillAndSubmit('alice', 'correct-horse')
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/chat'))
    expect(localStorage.getItem('huanvae-remember-user_id')).toBe('alice')
  })

  it('关闭记住账号后登录成功会清掉记住的 ID', async () => {
    vi.spyOn(useAuthStore.getState(), 'login').mockResolvedValue(undefined)
    localStorage.setItem('huanvae-remember-user_id', 'bob')
    renderLogin('/app/login')

    fireEvent.click(screen.getByRole('switch', { name: '记住账号' }))
    expect(screen.getByRole('switch', { name: '记住账号' })).toHaveAttribute('aria-checked', 'false')
    // 还没登录成功：localStorage 不动
    expect(localStorage.getItem('huanvae-remember-user_id')).toBe('bob')

    await fillAndSubmit('bob', 'correct-horse')
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/chat'))
    expect(localStorage.getItem('huanvae-remember-user_id')).toBeNull()
  })

  it('卡片下方的链接去注册页（而不是硬编码的登录页）', async () => {
    renderLogin('/app/login')

    expect(screen.getByText('还没有账户？')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: '创建新账户' }))

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/register'))
  })
})
