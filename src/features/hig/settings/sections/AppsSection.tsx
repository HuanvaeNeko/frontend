/**
 * 授权与应用（HIG）：已授权的 OAuth 应用列表，可取消授权（确认框 + `oauthApi.revokeGrant`）。
 */
import { useCallback, useEffect, useState } from 'react'
import { oauthApi, scopeLabelKey, type OAuthGrant } from '@/features/oauth/api/oauth'
import { useI18n } from '@/i18n/I18nProvider'
import { Avatar, Button, Row, Section, SectionFooter, SectionHeader, Text, useConfirm } from '../../design'
import { useUiToast } from '../../framework/toast'
import { SettingsColumn } from '../SettingsFrame'

const LOCAL_TEXT = {
  'zh-CN': { revokeDesc: '取消后「{app}」将无法继续访问你的账户数据，再次使用需要重新授权。' },
  'en-US': { revokeDesc: '"{app}" will no longer be able to access your account data. You will need to authorize it again to use it.' },
} as const

type Translate = (key: string, params?: Record<string, string | number>) => string

/** 授权时间：「刚刚授权 / 3 小时前授权 / 2 天前授权」。 */
export function grantedAgo(createdAt: string, t: Translate, now = Date.now()): string {
  const time = Date.parse(createdAt)
  if (Number.isNaN(time)) return ''
  const diff = Math.max(0, now - time)
  if (diff < 3_600_000) return t('shell.oauth.grantedJustNow')
  if (diff < 86_400_000) return t('shell.oauth.grantedHoursAgo', { n: Math.floor(diff / 3_600_000) })
  return t('shell.oauth.grantedDaysAgo', { n: Math.floor(diff / 86_400_000) })
}

export default function AppsSection() {
  const { t, locale } = useI18n()
  const text = LOCAL_TEXT[locale] ?? LOCAL_TEXT['zh-CN']
  const toast = useUiToast()
  const [grants, setGrants] = useState<OAuthGrant[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [revoking, setRevoking] = useState(false)
  const { confirm, dialog } = useConfirm()

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      setGrants(await oauthApi.listGrants())
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('shell.oauth.revokeFailed'))
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const requestRevoke = async (grant: OAuthGrant) => {
    const ok = await confirm({
      title: t('shell.oauth.revoke'),
      message: text.revokeDesc.replace('{app}', grant.app_name),
      confirmLabel: t('shell.oauth.confirm'),
      cancelLabel: t('shell.oauth.cancel'),
      destructive: true,
    })
    if (!ok) return
    setRevoking(true)
    try {
      await oauthApi.revokeGrant(grant.id)
      toast.success(t('shell.oauth.revoke'))
      await load()
    } catch (err) {
      toast.error(t('shell.oauth.revokeFailed'), err instanceof Error ? err.message : undefined)
    } finally {
      setRevoking(false)
    }
  }

  return (
    <SettingsColumn>
      <SectionHeader>{t('shell.oauth.grantsTitle')}</SectionHeader>
      <Section>
        {grants === null && !loadError ? <SectionFooter>{t('devices.loading')}</SectionFooter> : null}
        {loadError ? (
          <SectionFooter className="hig-settings-state">
            <Text as="span" variant="footnote" tone="secondary" className="hig-truncate">
              {loadError}
            </Text>
            <Button variant="gray" size="small" onClick={() => void load()}>
              {t('devices.retry')}
            </Button>
          </SectionFooter>
        ) : null}
        {grants && grants.length === 0 ? <SectionFooter>{t('shell.oauth.grantsEmpty')}</SectionFooter> : null}
        {grants?.map((grant) => {
          const scopes = grant.scope.split(' ').filter(Boolean).map((s) => t(scopeLabelKey(s)))
          const ago = grantedAgo(grant.created_at, t)
          const subtitle = [scopes.join(' · '), ago].filter(Boolean).join(' · ')
          return (
            <Row
              key={grant.id}
              leading={<Avatar name={grant.app_name} src={grant.app_logo_url || undefined} size={36} />}
              title={grant.app_name}
              subtitle={subtitle || undefined}
              chevron={false}
              accessory={
                <Button variant="gray" size="small" disabled={revoking} onClick={() => void requestRevoke(grant)}>
                  {t('shell.oauth.revoke')}
                </Button>
              }
            />
          )
        })}
      </Section>
      <SectionFooter>{t('shell.oauth.grantsHint')}</SectionFooter>
      {dialog}
    </SettingsColumn>
  )
}
