/**
 * 隐私（HIG）：能否被搜索 / 能否通过 ID 被添加 / 好友申请与群邀请的处理方式。
 * 逻辑对齐旧版 `PrivacySettings.tsx`：每个控件单独 `updateProfile({ 字段 })`，
 * 不做乐观更新（控件读的就是 store 里的 `profile`），请求期间禁用控件。
 *
 * `profile` 是持久化的：旧版本落盘的资料可能**没有**这几个字段，所以不能用
 * `profile !== null` 判断「已加载」——以字段齐全为准，不齐就自己拉一次。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { AtSign, Search, UserPlus, Users } from 'lucide-react'
import { PROFILE_POLICIES, type ProfilePolicy, type UpdateProfileRequest } from '@/features/profile/api/profile'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useI18n } from '@/i18n/I18nProvider'
import { Button, Glyph, Row, Section, SectionFooter, SegmentedControl, Text, Toggle } from '../../design'
import { useUiToast } from '../../framework/toast'

const POLICY_LABEL_KEY: Record<ProfilePolicy, string> = {
  manual: 'privacy.policy.manual',
  auto_accept: 'privacy.policy.autoAccept',
  auto_reject: 'privacy.policy.autoReject',
}

/** 隐私字段齐全才算「已加载」——落盘的旧资料可能缺字段，`undefined` 会被当成关闭渲染出来。 */
function hasPrivacyFields(profile: {
  allow_search?: unknown
  search_visible_by_id?: unknown
  friend_request_policy?: unknown
  group_invite_policy?: unknown
}): boolean {
  return typeof profile.allow_search === 'boolean' && typeof profile.search_visible_by_id === 'boolean' && typeof profile.friend_request_policy === 'string' && typeof profile.group_invite_policy === 'string'
}

export default function PrivacySection() {
  const { t } = useI18n()
  const toast = useUiToast()
  const profile = useProfileStore((s) => s.profile)
  const storeError = useProfileStore((s) => s.error)
  const loadProfile = useProfileStore((s) => s.loadProfile)
  const updateProfile = useProfileStore((s) => s.updateProfile)

  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const ready = profile !== null && hasPrivacyFields(profile)

  const load = useCallback(async () => {
    setLoadState('loading')
    try {
      await loadProfile()
      setLoadState('idle')
    } catch (err) {
      setLoadError(t('privacy.loadFailed', { message: err instanceof Error ? err.message : '' }))
      setLoadState('error')
    }
  }, [loadProfile, t])

  // 只在挂载时补拉一次；失败后由「重试」按钮触发，`isLoading` 变化不再重复拉。
  const startedRef = useRef(false)
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    if (!ready) void load()
  }, [ready, load])

  const save = async (patch: UpdateProfileRequest, description: string) => {
    setSaving(true)
    try {
      await updateProfile(patch)
      toast.success(t('privacy.saved'), description)
    } catch (err) {
      toast.error(t('privacy.saveFailed'), err instanceof Error ? err.message : t('privacy.retryLater'))
    } finally {
      setSaving(false)
    }
  }

  if (ready && profile) {
    return (
      <Section data-testid="privacy-section">
        <Row
          title={t('privacy.allowSearch')}
          subtitle={t('privacy.allowSearchHint')}
          icon={<Glyph icon={Search} size={17} />}
          iconColor="var(--sys-blue)"
          chevron={false}
          accessory={<Toggle label={t('privacy.allowSearch')} checked={profile.allow_search} disabled={saving} onChange={(checked) => void save({ allow_search: checked }, checked ? t('privacy.searchOn') : t('privacy.searchOff'))} />}
        />
        <Row
          title={t('privacy.searchById')}
          subtitle={t('privacy.searchByIdHint')}
          icon={<Glyph icon={AtSign} size={17} />}
          iconColor="var(--sys-indigo)"
          chevron={false}
          accessory={
            <Toggle
              label={t('privacy.searchById')}
              checked={profile.search_visible_by_id}
              disabled={saving || !profile.allow_search}
              onChange={(checked) => void save({ search_visible_by_id: checked }, t('privacy.searchByIdSaved'))}
            />
          }
        />
        <Row
          className="hig-settings-segment-row"
          title={t('privacy.friendPolicy')}
          icon={<Glyph icon={UserPlus} size={17} />}
          iconColor="var(--sys-green)"
          chevron={false}
          accessory={
            <SegmentedControl
              label={t('privacy.friendPolicy')}
              disabled={saving}
              options={PROFILE_POLICIES.map((policy) => ({ value: policy, label: t(POLICY_LABEL_KEY[policy]) }))}
              value={profile.friend_request_policy}
              onChange={(policy) => void save({ friend_request_policy: policy }, t('privacy.friendPolicySaved'))}
            />
          }
        />
        <Row
          className="hig-settings-segment-row"
          title={t('privacy.groupPolicy')}
          icon={<Glyph icon={Users} size={17} />}
          iconColor="var(--sys-orange)"
          chevron={false}
          accessory={
            <SegmentedControl
              label={t('privacy.groupPolicy')}
              disabled={saving}
              options={PROFILE_POLICIES.map((policy) => ({ value: policy, label: t(POLICY_LABEL_KEY[policy]) }))}
              value={profile.group_invite_policy}
              onChange={(policy) => void save({ group_invite_policy: policy }, t('privacy.groupPolicySaved'))}
            />
          }
        />
      </Section>
    )
  }

  const message = loadError ?? storeError ?? t('privacy.loadFailed', { message: '' })
  // 还没拿到明确失败（idle / loading，或 bootstrap 正在拉）都算「加载中」，避免首帧闪一下错误态。
  const waiting = loadState !== 'error'

  return (
    <Section data-testid="privacy-section">
      {waiting ? (
        <SectionFooter>{t('privacy.loading')}</SectionFooter>
      ) : (
        <SectionFooter className="hig-settings-state">
          <Text as="span" variant="footnote" tone="secondary" className="hig-truncate">
            {message}
          </Text>
          <Button variant="gray" size="small" onClick={() => void load()}>
            {t('privacy.retry')}
          </Button>
        </SectionFooter>
      )}
    </Section>
  )
}
