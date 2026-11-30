import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { Check, Eye, EyeOff } from 'lucide-react'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { useHydrated } from '@/lib/useHydrated'
import { PASSWORD_LIMITS } from '@/lib/passwordRules'
import { Button, Glyph, IconButton, TextField } from '../design'
import { UiPaneLoading } from '../framework'
import { UI_ROUTES } from '../framework/routes'
import { useUiToast } from '../framework/toast'
import { AuthActions, AuthCard, AuthField } from './AuthCard'
import { uiNextTarget } from './nextTarget'

const TEXT = {
  'zh-CN': { submitting: '创建中…' },
  'en-US': { submitting: 'Creating…' },
} as const

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type RegisterFormValues = { userId: string; nickname: string; email: string; password: string; confirmPassword: string; agreeTerms: boolean }
export type RegisterFormErrors = Partial<Record<keyof RegisterFormValues, string>>

const EMPTY_VALUES: RegisterFormValues = { userId: '', nickname: '', email: '', password: '', confirmPassword: '', agreeTerms: false }

type Translate = (key: string, params?: Record<string, string | number>) => string

export function validateRegister(values: RegisterFormValues, t: Translate): RegisterFormErrors {
  const errors: RegisterFormErrors = {}
  if (values.userId.trim().length < 3) errors.userId = t('auth.register.errUserId')
  if (!values.nickname.trim()) errors.nickname = t('auth.register.errNickname')
  if (!EMAIL_RE.test(values.email.trim())) errors.email = t('auth.register.errEmail')
  if (values.password.length < PASSWORD_LIMITS.newMin || values.password.length > PASSWORD_LIMITS.newMax) {
    errors.password = t('auth.register.errPasswordLength', { min: PASSWORD_LIMITS.newMin, max: PASSWORD_LIMITS.newMax })
  }
  if (values.confirmPassword !== values.password) errors.confirmPassword = t('common.passwordNotMatch')
  if (!values.agreeTerms) errors.agreeTerms = t('auth.register.errAgreeTerms')
  return errors
}

/** 1 弱 / 2 中 / 3 强：规则与经典版注册页一致。 */
export function passwordStrength(password: string): 1 | 2 | 3 {
  const variety = [[/[a-z]/], [/[A-Z]/], [/\d/], [/[^A-Za-z0-9]/]].filter(([re]) => re.test(password)).length
  if (password.length < PASSWORD_LIMITS.newMin) return 1
  if (password.length >= 12 || (password.length >= 8 && variety >= 3)) return 3
  if (password.length >= 8 || variety >= 2) return 2
  return 1
}

const STRENGTH_KEY = ['common.passwordWeak', 'common.passwordMedium', 'common.passwordStrong'] as const

function StrengthBar({ level }: { level: 1 | 2 | 3 }) {
  return (
    <div className="hig-strength" data-level={level}>
      {[1, 2, 3].map((seg) => (
        <span key={seg} className="hig-strength-seg" data-on={seg <= level ? 'true' : undefined} />
      ))}
    </div>
  )
}

export default function RegisterPage() {
  const { t, locale } = useI18n()
  // SSR 出来的表单在水合完成前不接收输入：否则水合前敲进去的字会被 React 丢掉（受控值回到空）。
  const hydrated = useHydrated()
  const text = TEXT[locale] ?? TEXT['zh-CN']
  const toast = useUiToast()
  const router = useRouter()
  const [params] = useSearchParams()
  const target = uiNextTarget(params.get('next'))
  const register = useAuthStore((s) => s.register)
  const login = useAuthStore((s) => s.login)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isRestoring = useAuthStore((s) => s.isRestoring)

  const [values, setValues] = useState<RegisterFormValues>(EMPTY_VALUES)
  const [submitted, setSubmitted] = useState(false)
  const [touched, setTouched] = useState<Partial<Record<keyof RegisterFormValues, boolean>>>({})
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const errors = validateRegister(values, t)
  const visibleError = (key: keyof RegisterFormValues) => (submitted || touched[key] ? errors[key] : undefined)
  const set = <K extends keyof RegisterFormValues>(key: K) => (value: RegisterFormValues[K]) => setValues((v) => ({ ...v, [key]: value }))
  const mark = (key: keyof RegisterFormValues) => () => setTouched((m) => ({ ...m, [key]: true }))

  if (isAuthenticated) return <Navigate to={target} replace />
  if (isRestoring) {
    return (
      <div className="hig-auth-screen">
        <UiPaneLoading label={t('auth.register.description')} />
      </div>
    )
  }

  const strength = passwordStrength(values.password)
  const strengthLabel = t(STRENGTH_KEY[strength - 1])
  const ruleLength = t('common.passwordRuleLength', { min: PASSWORD_LIMITS.newMin, max: PASSWORD_LIMITS.newMax })
  const passwordsMatch = values.confirmPassword.length > 0 && values.confirmPassword === values.password

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setSubmitted(true)
    if (Object.keys(errors).length > 0) return
    const user_id = values.userId.trim()
    const password = values.password
    setBusy(true)
    try {
      await register({ user_id, nickname: values.nickname.trim(), email: values.email.trim(), password })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.register.failed'))
      setBusy(false)
      return
    }
    try {
      await login({ user_id, password })
      router.replace(target)
    } catch {
      toast.success(t('auth.register.successPleaseLogin'))
      router.replace(UI_ROUTES.auth.login)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard
      wide
      description={t('auth.register.description')}
      alternate={{ label: t('auth.register.toLogin'), to: UI_ROUTES.auth.login }}
    >
      <form className="hig-auth-form" aria-label={t('auth.register.title')} onSubmit={handleSubmit} noValidate>
        {error ? (
          <p role="alert" className="hig-auth-note hig-auth-error">
            {error}
          </p>
        ) : null}
        <AuthField label={t('auth.register.userId')} htmlFor="register-user" error={visibleError('userId')}>
          <TextField disabled={!hydrated}
            id="register-user"
            name="user_id"
            autoComplete="username"
            placeholder={t('auth.register.userIdPlaceholder')}
            value={values.userId}
            onChange={(e) => set('userId')(e.target.value)}
            onBlur={mark('userId')}
            disabled={busy}
          />
        </AuthField>
        <AuthField label={t('auth.register.nickname')} htmlFor="register-nickname" error={visibleError('nickname')}>
          <TextField disabled={!hydrated}
            id="register-nickname"
            name="nickname"
            autoComplete="nickname"
            placeholder={t('auth.register.nicknamePlaceholder')}
            value={values.nickname}
            onChange={(e) => set('nickname')(e.target.value)}
            onBlur={mark('nickname')}
            disabled={busy}
          />
        </AuthField>
        <AuthField label={t('auth.register.email')} htmlFor="register-email" error={visibleError('email')}>
          <TextField disabled={!hydrated}
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={t('auth.register.emailPlaceholder')}
            value={values.email}
            onChange={(e) => set('email')(e.target.value)}
            onBlur={mark('email')}
            disabled={busy}
          />
        </AuthField>
        <AuthField
          label={t('auth.register.password')}
          htmlFor="register-password"
          error={visibleError('password')}
          hint={
            values.password ? (
              <span className="hig-auth-strength-note">
                <StrengthBar level={strength} />
                <span>
                  {t('common.passwordStrength')} · {strengthLabel} · {ruleLength}
                </span>
              </span>
            ) : (
              ruleLength
            )
          }
        >
          <div className="hig-auth-control">
            <TextField disabled={!hydrated}
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={t('auth.register.passwordPlaceholder', { min: PASSWORD_LIMITS.newMin })}
              value={values.password}
              onChange={(e) => set('password')(e.target.value)}
              onBlur={mark('password')}
              disabled={busy}
            />
            <IconButton label={showPassword ? t('auth.login.hidePassword') : t('auth.login.showPassword')} onClick={() => setShowPassword((v) => !v)} disabled={busy}>
              <Glyph icon={showPassword ? EyeOff : Eye} size={17} />
            </IconButton>
          </div>
        </AuthField>
        <AuthField
          label={t('auth.register.confirmPassword')}
          htmlFor="register-confirm"
          error={visibleError('confirmPassword')}
          hint={
            passwordsMatch ? (
              <span className="hig-auth-success">
                <Glyph icon={Check} size={17} />
                {t('common.passwordMatch')}
              </span>
            ) : undefined
          }
        >
          <div className="hig-auth-control">
            <TextField disabled={!hydrated}
              id="register-confirm"
              name="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={t('auth.register.confirmPasswordPlaceholder')}
              value={values.confirmPassword}
              onChange={(e) => set('confirmPassword')(e.target.value)}
              onBlur={mark('confirmPassword')}
              disabled={busy}
            />
            <IconButton label={showConfirm ? t('auth.login.hidePassword') : t('auth.login.showPassword')} onClick={() => setShowConfirm((v) => !v)} disabled={busy}>
              <Glyph icon={showConfirm ? EyeOff : Eye} size={17} />
            </IconButton>
          </div>
        </AuthField>
        <AuthField label={undefined} htmlFor="register-agree" error={visibleError('agreeTerms')}>
          <label className="hig-auth-check">
            <input id="register-agree" type="checkbox" checked={values.agreeTerms} onChange={(e) => set('agreeTerms')(e.target.checked)} disabled={busy} />
            <span>{t('auth.register.agreeTerms')}</span>
          </label>
        </AuthField>
        <AuthActions>
          <Button type="submit" variant="prominent" size="large" disabled={busy}>
            {busy ? text.submitting : t('auth.register.submit')}
          </Button>
        </AuthActions>
      </form>
    </AuthCard>
  )
}
