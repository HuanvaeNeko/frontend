/**
 * 账户与安全（HIG）：资料摘要 / 登录设备（可移除，当前设备移除即退出）/ 隐私 / 黑名单 / 修改密码入口 / 退出登录。
 * 设备数据与逻辑对齐旧版 DevicesPage：`authApi.getDevices/revokeDevice`，`is_current` 必须是 boolean，
 * 否则按响应形状异常处理。手机端没有设置侧栏，隐私与黑名单作为子分区放在这里，保证可达。
 * 确认框用 useConfirm（Alert）。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { KeyRound, Laptop, LogOut, Monitor, Smartphone } from 'lucide-react'
import { authApi, type DeviceInfo } from '@/features/auth/api/auth'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { Button, Glyph, Row, Section, SectionFooter, SectionHeader, Text, useConfirm } from '../../design'
import { UI_ROUTES } from '../../framework/routes'
import { useUiToast } from '../../framework/toast'
import { UserAvatar } from '../../framework/UserAvatar'
import { formatRelativeTime } from '../relativeTime'
import { SettingsColumn } from '../SettingsFrame'
import BlacklistSection from './BlacklistSection'
import PrivacySection from './PrivacySection'

type Translate = (key: string, params?: Record<string, string | number>) => string

/** 设备类型图标：按 user-agent 文本粗分，与旧版 DevicesPage 一致。 */
export function deviceIcon(info: string | undefined) {
  const text = (info ?? '').toLowerCase()
  if (/mobile|android|iphone|ipad/.test(text)) return <Glyph icon={Smartphone} size={17} />
  if (/mac|windows|linux/.test(text)) return <Glyph icon={Laptop} size={17} />
  return <Glyph icon={Monitor} size={17} />
}

/** 设备名：「Chrome 浏览器」，认不出浏览器就截断 user-agent。 */
export function deviceName(info: string | undefined, t: Translate): string {
  const match = /chrome|firefox|safari|edge/i.exec(info ?? '')
  if (match) return t('devices.browser', { name: match[0].charAt(0).toUpperCase() + match[0].slice(1) })
  if (info?.trim()) return info.length > 30 ? `${info.slice(0, 30)}…` : info
  return t('devices.unknown')
}

/** 响应形状不对（缺 is_current）时抛这个，调用方换成 i18n 文案。 */
class DeviceShapeError extends Error {}

function normalizeDevices(list: unknown): DeviceInfo[] {
  if (!Array.isArray(list)) throw new DeviceShapeError('devices is not an array')
  return list.map((item) => {
    const device = item as DeviceInfo
    if (typeof device.is_current !== 'boolean') throw new DeviceShapeError(`device ${device.device_id ?? '(no id)'} is_current missing`)
    return device
  })
}

type PendingRemoval = { device: DeviceInfo; kind: 'remove' | 'logout' }

export default function AccountSection() {
  const { t, locale } = useI18n()
  const router = useRouter()
  const toast = useUiToast()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const profile = useProfileStore((s) => s.profile)
  const name = profile?.user_nickname ?? user?.nickname ?? user?.user_id ?? ''
  const email = profile?.user_email ?? user?.email ?? user?.user_id ?? ''

  const [devices, setDevices] = useState<DeviceInfo[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const { confirm, dialog } = useConfirm()

  // useUiToast 每次渲染都返回新对象，不能进 useCallback 的依赖（否则 loadDevices 跟着重建，挂载 effect 变成循环拉取）；用 ref 转一手。
  const toastRef = useRef(toast)
  useEffect(() => {
    toastRef.current = toast
  }, [toast])

  const loadDevices = useCallback(async () => {
    setLoadError(null)
    try {
      const response = await authApi.getDevices()
      setDevices(normalizeDevices(response.devices))
    } catch (err) {
      const message = err instanceof DeviceShapeError || !(err instanceof Error) ? t('devices.loadFailed') : err.message
      setLoadError(message)
      // 行内有重试，但加载失败本身也提示一下（对齐旧版 DevicesPage 的 toast）。
      toastRef.current.error(t('devices.toast.loadFailed'), message)
    }
  }, [t])

  useEffect(() => {
    void loadDevices()
  }, [loadDevices])

  const runRemoval = async (pending: PendingRemoval) => {
    setRemoving(true)
    try {
      if (pending.kind === 'logout') {
        await logout()
        router.replace(UI_ROUTES.auth.login)
      } else {
        await authApi.revokeDevice(pending.device.device_id)
        toast.success(t('devices.toast.removed'))
        await loadDevices()
      }
    } catch (err) {
      toast.error(t('devices.toast.removeFailed'), err instanceof Error ? err.message : undefined)
    } finally {
      setRemoving(false)
    }
  }

  /** 设备行上的「移除 / 退出登录」：弹确认框，确认后再执行。 */
  const requestRemoval = async (device: DeviceInfo) => {
    const isCurrent = device.is_current
    const ok = await confirm({
      title: isCurrent ? t('devices.confirmLogoutTitle') : t('devices.confirmRemoveTitle'),
      message: isCurrent ? t('devices.confirmLogoutDesc') : t('devices.confirmRemoveDesc'),
      confirmLabel: t('devices.confirm'),
      cancelLabel: t('devices.cancel'),
      destructive: true,
    })
    if (ok) await runRemoval({ device, kind: isCurrent ? 'logout' : 'remove' })
  }

  const requestLogout = async () => {
    const ok = await confirm({
      title: t('shell.logoutConfirm.title'),
      message: t('shell.logoutConfirm.description'),
      confirmLabel: t('shell.logoutConfirm.confirm'),
      cancelLabel: t('shell.logoutConfirm.cancel'),
    })
    if (!ok) return
    await logout()
    router.replace(UI_ROUTES.auth.login)
  }

  return (
    <SettingsColumn>
      <SectionHeader>{t('shell.nav.profile')}</SectionHeader>
      <Section>
        <Row leading={<UserAvatar name={name} src={profile?.user_avatar_url ?? user?.avatar_url} size={44} />} title={name || t('profile.defaultName')} subtitle={email} chevron onClick={() => router.push(UI_ROUTES.profile)} />
      </Section>

      <SectionHeader>{t('shell.settings.devices')}</SectionHeader>
      <Section>
        <Row
          title={t('shell.settings.devices')}
          subtitle={t('devices.subtitle')}
          icon={<Glyph icon={KeyRound} size={17} />}
          iconColor="var(--sys-blue)"
          chevron={false}
          accessory={
            <Button variant="gray" size="small" disabled={devices === null} onClick={() => void loadDevices()}>
              {t('devices.refresh')}
            </Button>
          }
        />
        {devices === null && !loadError ? <SectionFooter>{t('devices.loading')}</SectionFooter> : null}
        {loadError ? (
          <SectionFooter className="hig-settings-state">
            <Text as="span" variant="footnote" tone="secondary" className="hig-truncate">
              {loadError}
            </Text>
            <Button variant="gray" size="small" onClick={() => void loadDevices()}>
              {t('devices.retry')}
            </Button>
          </SectionFooter>
        ) : null}
        {devices && devices.length === 0 ? <SectionFooter>{t('devices.empty')}</SectionFooter> : null}
        {devices?.map((device) => {
          const lastActive = device.last_active_at ? formatRelativeTime(device.last_active_at, t, Date.now(), locale) : null
          // 与旧版 DevicesPage 对齐：IP / 最后活跃一行，登录时间另起一行（手机上不至于折成四行），缺的那一项省略。
          const head = [
            `IP: ${device.ip_address?.trim() || t('devices.unknown')}`,
            lastActive ? t('devices.lastActive', { time: lastActive }) : null,
          ].filter((line): line is string => line !== null)
          const loginTime = device.created_at ? t('devices.loginTime', { time: new Date(device.created_at).toLocaleString(locale) }) : null
          const subtitle =
            head.length === 0 ? (loginTime ?? undefined) : (
              <>
                {head.join(' · ')}
                {loginTime ? (
                  <>
                    <br />
                    {loginTime}
                  </>
                ) : null}
              </>
            )
          return (
            <Row
              key={device.device_id}
              title={deviceName(device.device_info, t)}
              subtitle={subtitle}
              icon={deviceIcon(device.device_info)}
              iconColor="var(--sys-gray)"
              chevron={false}
              accessory={
                <>
                  {device.is_current ? <span className="hig-badge" data-variant="neutral">{t('devices.current')}</span> : null}
                  <Button variant={device.is_current ? 'plain' : 'gray'} size="small" disabled={removing} onClick={() => void requestRemoval(device)}>
                    {device.is_current ? t('shell.settings.logout') : t('devices.remove')}
                  </Button>
                </>
              }
            />
          )
        })}
        <SectionFooter className="hig-settings-note">
          <Text as="span" variant="footnote" tone="secondary">
            {t('devices.securityBody')}
          </Text>
        </SectionFooter>
      </Section>

      <SectionHeader>{t('shell.settings.privacy')}</SectionHeader>
      <PrivacySection />

      <SectionHeader>{t('shell.settings.blacklist.title')}</SectionHeader>
      <BlacklistSection />

      <SectionHeader>{t('shell.settings.account')}</SectionHeader>
      <Section>
        <Row
          title={t('shell.settings.changePassword')}
          subtitle={t('shell.settings.changePasswordHint')}
          icon={<Glyph icon={KeyRound} size={17} />}
          iconColor="var(--sys-green)"
          onClick={() => router.push(UI_ROUTES.profile)}
        />
        <Row title={t('shell.settings.logout')} subtitle={t('shell.logoutConfirm.description')} icon={<Glyph icon={LogOut} size={17} />} iconColor="var(--sys-red)" onClick={() => void requestLogout()} />
      </Section>
      {dialog}
    </SettingsColumn>
  )
}
