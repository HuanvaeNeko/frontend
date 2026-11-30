/**
 * 个人资料页（HIG / 系统设置风格，/app/profile）。
 * 逻辑对齐 Fluent 版与 `ProfileModal.tsx`：草稿从 `profile` 派生（`draftFromProfile`），只提交有变化的字段（`pickEdits`），
 * 校验与 `profileApi.updateProfile` 的 `assertValidUpdate` 同口径（`validateDraft`）；头像走 `profileApi.uploadAvatar`。
 * 与 Fluent 版的差异：编辑改为分组卡片内行内编辑（保存按钮在有改动时才可用），头像点击弹上传面板，修改密码是 Sheet。
 */
import { type ChangeEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, ChevronsUpDown, Eye, EyeOff, KeyRound } from 'lucide-react'
import { Navigate } from 'react-router'
import { AVATAR_FILE_ACCEPT } from '@/api/storage'
import { useAuthStore } from '@/features/auth/store/authStore'
import { type ProfileGender, PROFILE_GENDERS, type UpdateProfileRequest, type UserProfile, profileApi } from '@/features/profile/api/profile'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useI18n } from '@/i18n/I18nProvider'
import { ApiError } from '@/lib/apiEnvelope'
import { PASSWORD_LIMITS } from '@/lib/passwordRules'
import { AuthField } from '../auth/AuthCard'
import { SettingsColumn, SettingsHeader } from '../settings/SettingsFrame'
import { Button, Glyph, IconButton, Menu, Row, Section, SectionHeader, Sheet, Text, TextField } from '../design'
import { UiEmptyPane, UiPaneLoading, UI_ROUTES, UiSpinner, UserAvatar } from '../framework'
import { useUiToast } from '../framework/toast'
import './profile.css'

const LOCAL_TEXT = {
  'zh-CN': {
    avatar: '头像',
    choosePhoto: '选择图片',
    avatarHint: '支持 JPG、PNG、WebP，上传后会自动裁成方形。',
    edit: '编辑资料',
    userId: '用户 ID',
    region: '地区',
    birthday: '生日',
    gender: '性别',
    notSet: '未设置',
    male: '男',
    female: '女',
    other: '其他',
    admin: '管理员',
    account: '账户',
    changePassword: '修改密码',
    oldPassword: '旧密码',
    newPassword: '新密码',
    confirmPassword: '确认新密码',
    uploading: '上传中…',
    bio: '还没有签名',
    loading: '加载中…',
    retry: '重试',
    cancel: '取消',
  },
  'en-US': {
    avatar: 'Avatar',
    choosePhoto: 'Choose photo',
    avatarHint: 'JPG, PNG or WebP. The image is cropped to a square automatically.',
    edit: 'Edit profile',
    userId: 'User ID',
    region: 'Region',
    birthday: 'Birthday',
    gender: 'Gender',
    notSet: 'Not set',
    male: 'Male',
    female: 'Female',
    other: 'Other',
    admin: 'Admin',
    account: 'Account',
    changePassword: 'Change password',
    oldPassword: 'Current password',
    newPassword: 'New password',
    confirmPassword: 'Confirm new password',
    uploading: 'Uploading…',
    bio: 'No signature yet',
    loading: 'Loading…',
    retry: 'Retry',
    cancel: 'Cancel',
  },
} as const

type Locale = keyof typeof LOCAL_TEXT
type ProfileText = (typeof LOCAL_TEXT)[Locale]

/** 编辑草稿：输入框只认字符串，`null` 一律是空串（与 pickProfileEdits 的约定一致）。 */
export type ProfileDraft = { nickname: string; email: string; signature: string; region: string; birthday: string; gender: string }
export type DraftErrors = Partial<Record<keyof ProfileDraft, string>>

const GENDER_LABEL: Record<ProfileGender, 'male' | 'female' | 'other'> = { male: 'male', female: 'female', other: 'other' }

export function draftFromProfile(profile: UserProfile | null): ProfileDraft {
  return {
    nickname: profile?.user_nickname ?? '',
    email: profile?.user_email ?? '',
    signature: profile?.user_signature ?? '',
    region: profile?.region ?? '',
    birthday: profile?.birthday ?? '',
    gender: profile?.gender ?? '',
  }
}

/** 与 `assertValidUpdate` 同口径的前端校验，错误文案复用 `profile.validation.*`。 */
export function validateDraft(draft: ProfileDraft, t: (key: string, params?: Record<string, string | number>) => string): DraftErrors {
  const errors: DraftErrors = {}
  const nickname = draft.nickname.trim()
  if (nickname.length < 1 || nickname.length > 50) errors.nickname = t('profile.validation.nicknameLength', { min: 1, max: 50 })
  if (draft.signature.length > 200) errors.signature = t('profile.validation.signatureTooLong', { max: 200 })
  if (draft.region.length > 100) errors.region = t('profile.validation.regionTooLong', { max: 100 })
  if (draft.birthday && !/^\d{4}-\d{2}-\d{2}$/.test(draft.birthday)) errors.birthday = t('profile.validation.birthdayFormat')
  return errors
}

/** 只挑出有变化的字段；gender 不能清空（后端枚举校验），所以空串不会被提交。 */
export function pickEdits(source: UserProfile | null, draft: ProfileDraft): UpdateProfileRequest {
  const current = draftFromProfile(source)
  const edits: UpdateProfileRequest = {}
  if (draft.nickname.trim() !== current.nickname) edits.nickname = draft.nickname.trim()
  if (draft.email.trim() !== current.email) edits.email = draft.email.trim()
  if (draft.signature !== current.signature) edits.signature = draft.signature
  if (draft.region.trim() !== current.region) edits.region = draft.region.trim()
  if (draft.birthday !== current.birthday) edits.birthday = draft.birthday
  if (draft.gender && draft.gender !== current.gender && (PROFILE_GENDERS as readonly string[]).includes(draft.gender)) edits.gender = draft.gender as ProfileGender
  return edits
}

function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return iso
  return new Date(time).toISOString().slice(0, 10)
}

/** 行内编辑行：左侧标签，右侧输入框（错误与提示在输入框下方）。 */
function EditRow({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="hig-row hig-profile-row">
      <label className="hig-profile-label" htmlFor={id}>
        {label}
      </label>
      <span className="hig-profile-field">
        {children}
        {error ? <span role="alert" className="hig-profile-error hig-footnote">{error}</span> : null}
        {hint && !error ? <Text as="span" variant="footnote" tone="secondary" className="hig-profile-count">{hint}</Text> : null}
      </span>
    </div>
  )
}

export default function ProfilePage() {
  const { t, locale } = useI18n()
  const text = LOCAL_TEXT[locale as Locale] ?? LOCAL_TEXT['zh-CN']
  const toast = useUiToast()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const profile = useProfileStore((s) => s.profile)
  const isLoading = useProfileStore((s) => s.isLoading)
  const error = useProfileStore((s) => s.error)
  const loadProfile = useProfileStore((s) => s.loadProfile)
  const updateProfile = useProfileStore((s) => s.updateProfile)
  const setAvatarUrl = useProfileStore((s) => s.setAvatarUrl)
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)

  // 草稿只在「没有未保存改动」时跟随 store 里的资料刷新，避免输入被后台刷新覆盖
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromProfile(profile))
  const latestDraft = useRef(draft)
  useEffect(() => {
    latestDraft.current = draft
  }, [draft])
  useEffect(() => {
    if (Object.keys(pickEdits(profile, latestDraft.current)).length === 0) setDraft(draftFromProfile(profile))
  }, [profile])
  const [touched, setTouched] = useState<Partial<Record<keyof ProfileDraft, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const errors = useMemo(() => validateDraft(draft, t), [draft, t])
  const edits = useMemo(() => pickEdits(profile, draft), [profile, draft])
  const dirty = Object.keys(edits).length > 0

  // UiShell 的 bootstrap 已经拉过资料；直接打开 /app/profile 时兜底再拉一次
  useEffect(() => {
    if (!profile && !isLoading) void loadProfile()
  }, [profile, isLoading, loadProfile])

  if (!isAuthenticated) return <Navigate to={UI_ROUTES.auth.login} replace />

  const write = (key: keyof ProfileDraft) => (v: string) => {
    setDraft((d) => ({ ...d, [key]: v }))
    setTouched((m) => ({ ...m, [key]: true }))
  }
  const value = (key: keyof ProfileDraft) => draft[key]
  const visibleError = (key: keyof ProfileDraft) => (submitted || touched[key] ? errors[key] : undefined)

  const submit = async () => {
    setSubmitted(true)
    if (Object.keys(errors).length > 0 || saving) return
    if (!dirty) return
    setSaving(true)
    try {
      await updateProfile(edits)
      setDraft(draftFromProfile(useProfileStore.getState().profile))
      setTouched({})
      setSubmitted(false)
      toast.success(t('profile.saved'))
    } catch (err) {
      toast.error(t('profile.updateFailed'), err instanceof Error ? err.message : undefined)
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    setDraft(draftFromProfile(profile))
    setTouched({})
    setSubmitted(false)
  }

  const onAvatarFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const result = await profileApi.uploadAvatar(file)
      setAvatarUrl(result.file_url)
      toast.success(t('profile.avatar.uploaded'))
      setAvatarOpen(false)
    } catch (err) {
      toast.error(t('profile.avatar.uploadFailed'), err instanceof Error ? err.message : undefined)
      setUploading(false)
      return
    }
    setUploading(false)
    // 上传已经成功（后端已落库、头像也已就地更新）：随后的整份资料读回只是拉齐其余字段，
    // 失败不能被报成「上传失败」（与 profileStore.updateProfile 的 PUT/GET 分离同理）。
    void loadProfile().catch(console.error)
  }

  if (!profile) {
    if (isLoading) return <UiPaneLoading label={text.loading} />
    return (
      <UiEmptyPane
        title={t('profile.errors.load')}
        action={
          <Button variant="prominent" size="large" onClick={() => void loadProfile()}>
            {text.retry}
          </Button>
        }
      >
        {error}
      </UiEmptyPane>
    )
  }

  const name = profile.user_nickname || t('profile.defaultName')
  const genderLabel = draft.gender ? text[GENDER_LABEL[draft.gender as ProfileGender] ?? 'other'] : text.notSet
  const details: Array<{ label: string; value: string | null }> = [
    { label: text.userId, value: profile.user_id },
    { label: t('profile.fields.email'), value: profile.user_email },
    { label: t('profile.account.createdAt'), value: formatDate(profile.created_at) },
    { label: t('profile.account.updatedAt'), value: formatDate(profile.updated_at) },
  ]

  return (
    <div className="hig-profile">
      <SettingsHeader title={t('shell.nav.profile')} />
      <div className="hig-pane-body">
        <SettingsColumn>
          <div className="hig-profile-hero">
            <button type="button" className="hig-profile-avatar" onClick={() => setAvatarOpen(true)} aria-label={t('profile.avatar.changeHint')} disabled={uploading}>
              <UserAvatar name={name} src={profile.user_avatar_url} size={96} />
              <span className="hig-profile-avatar-badge" aria-hidden="true">
                {uploading ? <UiSpinner size={16} /> : <Glyph icon={Camera} size={17} />}
              </span>
            </button>
            <input ref={fileInput} type="file" accept={AVATAR_FILE_ACCEPT} hidden onChange={onAvatarFile} data-testid="profile-avatar-input" />
            <div className="hig-profile-name">
              <Text as="h2" variant="title1">
                {name}
              </Text>
              {profile.admin === 'true' ? <span className="hig-badge" data-variant="tint">{text.admin}</span> : null}
            </div>
            <Text as="p" variant="callout" tone={profile.user_signature ? 'default' : 'tertiary'} className="hig-profile-bio">
              {profile.user_signature || text.bio}
            </Text>
          </div>

          <SectionHeader>{text.edit}</SectionHeader>
          <Section>
            <EditRow id="profile-nickname" label={t('profile.fields.nickname')} error={visibleError('nickname')}>
              <TextField id="profile-nickname" value={value('nickname')} onChange={(e) => write('nickname')(e.target.value)} placeholder={t('profile.fields.nicknamePlaceholder')} maxLength={50} autoComplete="nickname" />
            </EditRow>
            <EditRow id="profile-signature" label={t('profile.fields.signature')} error={visibleError('signature')} hint={`${value('signature').length} / 200`}>
              <TextField id="profile-signature" multiline value={value('signature')} onChange={(e) => write('signature')(e.target.value)} placeholder={t('profile.fields.signaturePlaceholder')} maxLength={200} />
            </EditRow>
            <EditRow id="profile-region" label={text.region} error={visibleError('region')}>
              <TextField id="profile-region" value={value('region')} onChange={(e) => write('region')(e.target.value)} maxLength={100} />
            </EditRow>
            <EditRow id="profile-birthday" label={text.birthday} error={visibleError('birthday')}>
              <TextField id="profile-birthday" type="date" value={value('birthday')} onChange={(e) => write('birthday')(e.target.value)} />
            </EditRow>
            <div className="hig-row hig-profile-row">
              <span className="hig-profile-label">{text.gender}</span>
              <span className="hig-profile-field">
                <Menu
                  items={[
                    ...(value('gender') === '' ? [{ id: '', label: text.notSet }] : []),
                    ...PROFILE_GENDERS.map((g) => ({ id: g, label: text[GENDER_LABEL[g]] })),
                  ]}
                  onSelect={(id) => write('gender')(id)}
                  align="end"
                >
                  {({ toggle, triggerProps }) => (
                    <Button variant="gray" className="hig-profile-gender" {...triggerProps} onClick={toggle}>
                      {genderLabel}
                      <Glyph icon={ChevronsUpDown} size={17} />
                    </Button>
                  )}
                </Menu>
              </span>
            </div>
          </Section>
          <div className="hig-profile-actions">
            <Button variant="plain" onClick={reset} disabled={!dirty || saving}>
              {t('profile.reset')}
            </Button>
            <Button variant="prominent" onClick={() => void submit()} disabled={!dirty || saving}>
              {t('profile.save')}
            </Button>
          </div>

          <SectionHeader>{text.account}</SectionHeader>
          <Section data-testid="profile-details">
            {details.map((item) => (
              <Row key={item.label} title={item.label} chevron={false} accessory={item.value ?? text.notSet} />
            ))}
          </Section>

          <SectionHeader>{t('shell.settings.account')}</SectionHeader>
          <Section>
            <Row title={text.changePassword} subtitle={t('shell.settings.changePasswordHint')} icon={<Glyph icon={KeyRound} size={17} />} iconColor="var(--sys-green)" onClick={() => setPasswordOpen(true)} />
          </Section>
        </SettingsColumn>
      </div>

      <Sheet
        open={avatarOpen}
        onClose={() => {
          if (!uploading) setAvatarOpen(false)
        }}
        title={text.avatar}
        footer={
          <Button variant="plain" onClick={() => setAvatarOpen(false)}>
            {text.cancel}
          </Button>
        }
      >
        <div className="hig-profile-avatar-sheet">
          <UserAvatar name={name} src={profile.user_avatar_url} size={96} />
          <Text as="p" variant="callout" tone="secondary">
            {text.avatarHint}
          </Text>
          <Button variant="prominent" disabled={uploading} onClick={() => fileInput.current?.click()}>
            <Glyph icon={Camera} size={17} />
            {uploading ? text.uploading : text.choosePhoto}
          </Button>
        </div>
      </Sheet>

      <ChangePasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} text={text} />
    </div>
  )
}

function ChangePasswordSheet({ open, onClose, text }: { open: boolean; onClose: () => void; text: ProfileText }) {
  const { t } = useI18n()
  const toast = useUiToast()
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    if (busy) return
    setError(null)
    onClose()
  }

  const submit = async () => {
    if (busy) return
    if (newPassword.length < PASSWORD_LIMITS.newMin) {
      setError(t('profile.password.newTooShort', { min: PASSWORD_LIMITS.newMin }))
      return
    }
    if (newPassword.length > PASSWORD_LIMITS.newMax) {
      setError(t('profile.password.newTooLong', { max: PASSWORD_LIMITS.newMax }))
      return
    }
    if (newPassword !== confirm) {
      setError(t('profile.password.mismatch'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await profileApi.changePassword({ old_password: oldPassword, new_password: newPassword })
      toast.success(t('profile.password.changed'))
      onClose()
      setOldPassword('')
      setNewPassword('')
      setConfirm('')
      setShowNew(false)
      setShowConfirm(false)
    } catch (err) {
      // 401 在这个端点上不是「登录态失效」，而是旧密码不对（旧版 ProfileModal 同样映射）
      setError(err instanceof ApiError && err.status === 401 ? t('profile.password.oldIncorrect') : err instanceof Error ? err.message : t('profile.password.changeFailedTitle'))
    } finally {
      setBusy(false)
    }
  }

  const revealToggle = (shown: boolean, toggle: () => void) => (
    <IconButton label={shown ? t('auth.login.hidePassword') : t('auth.login.showPassword')} onClick={toggle} disabled={busy}>
      <Glyph icon={shown ? EyeOff : Eye} size={17} />
    </IconButton>
  )

  return (
    <Sheet
      open={open}
      onClose={close}
      title={text.changePassword}
      footer={
        <>
          <Button variant="plain" onClick={close} disabled={busy}>
            {text.cancel}
          </Button>
          <Button variant="prominent" onClick={() => void submit()} disabled={busy}>
            {t('profile.save')}
          </Button>
        </>
      }
    >
      <form
        className="hig-auth-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {error ? <p role="alert" className="hig-auth-note hig-auth-error">{error}</p> : null}
        <AuthField label={text.oldPassword} htmlFor="profile-old-password">
          <TextField id="profile-old-password" type="password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} autoComplete="current-password" placeholder={t('profile.password.oldPlaceholder')} />
        </AuthField>
        <AuthField label={text.newPassword} htmlFor="profile-new-password" hint={t('profile.password.tipLength', { min: PASSWORD_LIMITS.newMin, max: PASSWORD_LIMITS.newMax })}>
          <div className="hig-auth-control">
            <TextField id="profile-new-password" type={showNew ? 'text' : 'password'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" placeholder={t('profile.password.newPlaceholder', { min: PASSWORD_LIMITS.newMin })} disabled={busy} />
            {revealToggle(showNew, () => setShowNew((v) => !v))}
          </div>
        </AuthField>
        <AuthField label={text.confirmPassword} htmlFor="profile-confirm-password" error={confirm && confirm !== newPassword ? t('profile.password.mismatch') : undefined}>
          <div className="hig-auth-control">
            <TextField id="profile-confirm-password" type={showConfirm ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" placeholder={t('profile.password.confirmPlaceholder')} disabled={busy} />
            {revealToggle(showConfirm, () => setShowConfirm((v) => !v))}
          </div>
        </AuthField>
      </form>
    </Sheet>
  )
}
