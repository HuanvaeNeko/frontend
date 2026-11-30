import type { ReactNode } from 'react'
import { MessagesSquare } from 'lucide-react'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { Button, LiquidGlass, Text, iconProps } from '../design'
import './auth.css'

/** 预览版自有的文案（没有 i18n 键的部分），按 UI_TEXT 的模式按语言切换。 */
export const AUTH_TEXT = {
  'zh-CN': {
    product: 'Huanvae Chat',
    backToClassic: '回到旧版',
    needUserId: '请输入用户 ID',
    needPassword: '请输入密码',
    noAccount: '还没有账户？',
    hasAccount: '已有账户？',
  },
  'en-US': {
    product: 'Huanvae Chat',
    backToClassic: 'Back to classic',
    needUserId: 'Enter your user ID',
    needPassword: 'Enter your password',
    noAccount: 'No account yet?',
    hasAccount: 'Already have an account?',
  },
} as const

export function useAuthText() {
  const { locale } = useI18n()
  return AUTH_TEXT[locale] ?? AUTH_TEXT['zh-CN']
}

/**
 * 登录 / 注册页的外框：整屏容器（盖在 .hig-wallpaper 之上）+ 一张玻璃窗口卡片
 * + 卡片下方的「回到旧版」。
 */
export function AuthCard({ wide = false, description, children, footer }: { wide?: boolean; description: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const text = useAuthText()
  const router = useRouter()
  return (
    <div className="hig-auth-screen">
      <LiquidGlass className="hig-auth-card" data-wide={wide ? 'true' : undefined} radius={28}>
        <header className="hig-auth-brand">
          <span className="hig-auth-logo" aria-hidden="true">
            <MessagesSquare {...iconProps(24)} />
          </span>
          <Text as="div" variant="title1">
            {text.product}
          </Text>
          <Text as="p" variant="callout" tone="secondary">
            {description}
          </Text>
        </header>
        {children}
        {footer ? <div className="hig-auth-footer">{footer}</div> : null}
      </LiquidGlass>
      <Button variant="plain" size="small" onClick={() => router.push(ROUTES.auth.login)}>
        {text.backToClassic}
      </Button>
    </div>
  )
}

/** 标签 + 控件 + 脚注（错误 / 提示）。TextField 自己不带 label，这里补上；label 为空时（自带文字的复选框）不渲染。 */
export function AuthField({ label, htmlFor, error, hint, children }: { label?: ReactNode; htmlFor: string; error?: string | null; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="hig-auth-field">
      {label ? (
        <label className="hig-auth-label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p role="alert" className="hig-auth-note hig-auth-error">
          {error}
        </p>
      ) : hint ? (
        <p className="hig-auth-note">{hint}</p>
      ) : null}
    </div>
  )
}

/** 卡片内的行内操作（记住我 / 忘记密码）。 */
export function AuthInlineRow({ children }: { children: ReactNode }) {
  return <div className="hig-auth-inline">{children}</div>
}

export function AuthActions({ children }: { children: ReactNode }) {
  return <div className="hig-auth-actions">{children}</div>
}
