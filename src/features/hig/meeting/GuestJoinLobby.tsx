import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { useI18n } from '@/i18n/I18nProvider'
import { useHydrated } from '@/lib/useHydrated'
import { ROUTES } from '@/lib/routes'
import { AuthField } from '../auth/AuthCard'
import { Button, LiquidGlass, Text, TextField } from '../design'

/**
 * 访客加入大厅（HIG / Liquid Glass 版）。
 * - 持邀请链接的访客无需登录即可入会：后端 join 接口不要求鉴权，这里只先问一个名字。
 * - 「登录后加入」保留 ?next= 回跳：登录完成后回到同一个房间地址。
 * - 独立于 VideoMeetingPage 渲染，但共享 meeting.css 里的 hig-vm-* 样式。
 */
export function GuestJoinLobby({ roomId, onJoin }: { roomId: string; onJoin: (name: string) => void }) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  // SSR 出来的表单在水合完成前不接收输入：否则水合前敲进去的字会被 React 丢掉（受控值回到空）。
  const hydrated = useHydrated()
  const location = useLocation()
  const trimmed = name.trim()
  const next = `${location.pathname}${location.search}`

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (trimmed) onJoin(trimmed)
  }

  return (
    <div className="hig-vm-lobby" data-testid="video-meeting">
      <LiquidGlass className="hig-vm-lobby-card" radius={28}>
        <Text as="h1" variant="largetitle">{t('chat.webrtc.guestTitle')}</Text>
        <Text as="p" variant="callout" tone="secondary" className="hig-vm-mono">{t('chat.webrtc.guestRoom', { id: roomId })}</Text>
        <form className="hig-vm-lobby-form" onSubmit={handleSubmit}>
          <AuthField label={t('chat.webrtc.guestName')} htmlFor="vm-guest-name">
            <TextField disabled={!hydrated}
              id="vm-guest-name"
              data-testid="vm-guest-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={32}
              placeholder={t('chat.webrtc.guestNamePlaceholder')}
              autoComplete="nickname"
            />
          </AuthField>
          <Button type="submit" variant="prominent" size="large" disabled={!trimmed} data-testid="vm-guest-join">
            {t('chat.webrtc.guestJoin')}
          </Button>
        </form>
        <Link className="hig-vm-lobby-link" to={`${ROUTES.auth.login}?next=${encodeURIComponent(next)}`}>
          {t('chat.webrtc.guestLogin')}
        </Link>
      </LiquidGlass>
    </div>
  )
}
