import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { Eye, EyeOff, TriangleExclamationPoint } from 'lucide-react'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { useHydrated } from '@/lib/useHydrated'
import { Button, Glyph, IconButton, Text, TextField, Toggle } from '../design'
import { UiPaneLoading } from '../framework'
import { UI_ROUTES } from '../framework/routes'
import { AuthActions, AuthCard, AuthField, AuthInlineRow, useAuthText } from './AuthCard'
import { uiNextTarget } from './nextTarget'

const TEXT = {
  'zh-CN': { signingIn: '登录中…', checking: '正在检查登录状态…' },
  'en-US': { signingIn: 'Signing in…', checking: 'Checking your session…' },
} as const

/** 与经典版 LoginForm 共用，这样两个界面的「记住账号」是同一个开关。 */
const REMEMBER_KEY = 'huanvae-remember-user_id'

function readRememberedUser(): string {
  try {
    return localStorage.getItem(REMEMBER_KEY) ?? ''
  } catch {
    return ''
  }
}

export default function LoginPage() {
  const { t, locale } = useI18n()
  // SSR 出来的表单在水合完成前不接收输入：否则水合前敲进去的字会被 React 丢掉（受控值回到空）。
  const hydrated = useHydrated()
  const text = TEXT[locale] ?? TEXT['zh-CN']
  const authText = useAuthText()
  const router = useRouter()
  const [params] = useSearchParams()
  const target = uiNextTarget(params.get('next'))
  const login = useAuthStore((s) => s.login)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isRestoring = useAuthStore((s) => s.isRestoring)

  const [userId, setUserId] = useState(readRememberedUser)
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(() => readRememberedUser() !== '')
  const [showPassword, setShowPassword] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userIdError, setUserIdError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  // 服务端报错和两个字段的校验提示共用一行固定高度的位置：出报错时卡片不变高，标题和输入框不跳。
  const formError = error ?? userIdError ?? passwordError

  if (isAuthenticated) return <Navigate to={target} replace />
  if (isRestoring) {
    return (
      <div className="hig-auth-screen">
        <UiPaneLoading label={text.checking} />
      </div>
    )
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const trimmed = userId.trim()
    setUserIdError(trimmed ? null : authText.needUserId)
    setPasswordError(password ? null : authText.needPassword)
    if (!trimmed || !password) return
    setBusy(true)
    setError(null)
    try {
      await login({ user_id: trimmed, password })
      // 「记住我」只在登录成功之后落盘（旧版 LoginForm 的行为）：失败的尝试不该改写记住的 ID。
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, trimmed)
        else localStorage.removeItem(REMEMBER_KEY)
      } catch {
        // 隐私模式下写不进去就记不住，不影响登录
      }
      router.replace(target)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.login.errorDefault'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard
      description={t('auth.login.description')}
      alternate={{ text: authText.noAccount, label: t('auth.login.createAccount'), to: UI_ROUTES.auth.register }}
    >
      <form className="hig-auth-form" aria-label={t('auth.login.title')} onSubmit={handleSubmit} noValidate>
        <AuthField label={t('auth.login.userId')} htmlFor="login-user">
          <TextField
            id="login-user"
            name="user_id"
            autoComplete="username"
            placeholder={t('auth.login.userIdPlaceholder')}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            disabled={busy || !hydrated}
            aria-invalid={userIdError ? true : undefined}
            aria-describedby={userIdError ? 'login-error' : undefined}
          />
        </AuthField>
        <AuthField label={t('auth.login.password')} htmlFor="login-password">
          <div className="hig-auth-control">
            <TextField
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder={t('auth.login.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy || !hydrated}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? 'login-error' : undefined}
            />
            <IconButton label={showPassword ? t('auth.login.hidePassword') : t('auth.login.showPassword')} onClick={() => setShowPassword((v) => !v)} disabled={busy}>
              <Glyph icon={showPassword ? EyeOff : Eye} size={17} />
            </IconButton>
          </div>
        </AuthField>
        <p role={formError ? 'alert' : undefined} id="login-error" aria-live="polite" className="hig-auth-note hig-auth-error hig-auth-error-slot">
          {formError ? (
            <>
              <Glyph icon={TriangleExclamationPoint} size={17} />
              {formError}
            </>
          ) : null}
        </p>
        <AuthActions>
          <Button type="submit" variant="prominent" size="large" disabled={busy}>
            {busy ? text.signingIn : t('auth.login.submit')}
          </Button>
        </AuthActions>
        <AuthInlineRow>
          <span className="hig-inline-label">
            <Toggle label={t('auth.login.rememberMe')} checked={remember} onChange={setRemember} />
            <Text variant="subheadline" tone="secondary">
              {t('auth.login.rememberMe')}
            </Text>
          </span>
          <Button variant="plain" size="small" aria-expanded={hintOpen} aria-controls="login-forgot-hint" onClick={() => setHintOpen((v) => !v)}>
            {t('auth.login.forgotPassword')}
          </Button>
        </AuthInlineRow>
        {hintOpen ? (
          <p id="login-forgot-hint" className="hig-auth-note">
            {t('auth.login.forgotPasswordHint')}
          </p>
        ) : null}
      </form>
    </AuthCard>
  )
}
