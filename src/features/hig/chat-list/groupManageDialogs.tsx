import { useState, type FormEvent } from 'react'
import type { GroupMember } from '@/features/chat/api/groups'
import { useI18n } from '@/i18n/I18nProvider'
import { Button, Text, TextField, Toggle } from '../design'
import { DialogFrame, errorMessage, Field } from './contactsDialogs'
import { useText } from './text'

interface SheetProps {
  onClose: () => void
}

/**
 * 单字段文本编辑（群名称 / 群简介）。挂载即打开（同 contactsDialogs 的做法）。
 * `onSubmit` 失败时抛错，错误显示在字段下方，Sheet 不关。
 */
export function GroupTextSheet({
  title,
  label,
  placeholder,
  initial,
  multiline = false,
  maxLength,
  submitLabel,
  submitTestId,
  onSubmit,
  onClose,
}: SheetProps & {
  title: string
  label: string
  placeholder: string
  initial: string
  multiline?: boolean
  maxLength?: number
  submitLabel: string
  submitTestId: string
  onSubmit: (value: string) => Promise<void>
}) {
  const { t } = useI18n()
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = value.trim()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !trimmed) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(trimmed)
      onClose()
    } catch (err) {
      setError(errorMessage(err, t('groupManage.actionFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogFrame
      title={title}
      onClose={onClose}
      formId="group-text-form"
      onSubmit={(event) => void submit(event)}
      busy={busy}
      busyLabel={submitLabel}
      submitLabel={submitLabel}
      submitTestId={submitTestId}
    >
      <Field id="group-text" label={label} error={error}>
        <TextField
          id="group-text"
          value={value}
          multiline={multiline}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={label}
          onChange={(event) => setValue(event.target.value)}
          data-testid={`${submitTestId}-input`}
        />
      </Field>
    </DialogFrame>
  )
}

/** 邀请成员：按用户 ID（逗号 / 空格分隔）批量邀请；结果由页面弹 toast，这里只负责收集。 */
export function InviteSheet({ onClose, onInvite }: SheetProps & { onInvite: (userIds: string[]) => Promise<void> }) {
  const { t } = useI18n()
  const text = useText()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const userIds = [...new Set(value.split(/[,，\s]+/).map((id) => id.trim()).filter(Boolean))]

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || userIds.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await onInvite(userIds)
      onClose()
    } catch (err) {
      setError(errorMessage(err, t('groupManage.invite.failed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogFrame
      title={t('groupManage.members.invite')}
      onClose={onClose}
      formId="group-invite-form"
      onSubmit={(event) => void submit(event)}
      busy={busy}
      busyLabel={t('groupManage.invite.submit')}
      submitLabel={t('groupManage.invite.submit')}
      submitTestId="group-invite-submit"
    >
      <Text variant="callout" tone="secondary" className="hig-dialog-body-text">
        {t('groupManage.invite.description')}
      </Text>
      <Field id="group-invite-user-ids" label={t('groupManage.invite.userIdsLabel')} error={error}>
        <TextField
          id="group-invite-user-ids"
          value={value}
          multiline
          placeholder={text.invitePlaceholder}
          aria-label={t('groupManage.invite.userIdsLabel')}
          onChange={(event) => setValue(event.target.value)}
          data-testid="group-invite-user-ids"
        />
      </Field>
    </DialogFrame>
  )
}

export interface NoticeDraft {
  title: string
  content: string
  isPinned: boolean
}

/** 发布公告：标题 + 内容必填，可选置顶。 */
export function NoticeSheet({ onClose, onSubmit }: SheetProps & { onSubmit: (draft: NoticeDraft) => Promise<void> }) {
  const { t } = useI18n()
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [pinned, setPinned] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = title.trim().length > 0 && content.trim().length > 0

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit({ title: title.trim(), content: content.trim(), isPinned: pinned })
      onClose()
    } catch (err) {
      setError(errorMessage(err, t('groupManage.notices.publishFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogFrame
      title={t('groupManage.notices.dialogTitle')}
      onClose={onClose}
      formId="group-notice-form"
      onSubmit={(event) => void submit(event)}
      busy={busy}
      busyLabel={t('groupManage.notices.submit')}
      submitLabel={t('groupManage.notices.submit')}
      submitTestId="group-notice-submit"
    >
      <Text variant="callout" tone="secondary" className="hig-dialog-body-text">
        {t('groupManage.notices.dialogDescription')}
      </Text>
      <Field id="group-notice-title" label={t('groupManage.notices.titleLabel')} error={error}>
        <TextField
          id="group-notice-title"
          value={title}
          placeholder={t('groupManage.notices.titlePlaceholder')}
          aria-label={t('groupManage.notices.titleLabel')}
          onChange={(event) => setTitle(event.target.value)}
          data-testid="group-notice-title"
        />
      </Field>
      <Field id="group-notice-content" label={t('groupManage.notices.contentLabel')}>
        <TextField
          id="group-notice-content"
          value={content}
          multiline
          placeholder={t('groupManage.notices.contentPlaceholder')}
          aria-label={t('groupManage.notices.contentLabel')}
          onChange={(event) => setContent(event.target.value)}
          data-testid="group-notice-content"
        />
      </Field>
      <div className="hig-dialog-toggle-row">
        <Text variant="subheadline" className="hig-dialog-label">
          {t('groupManage.notices.pinLabel')}
        </Text>
        <Toggle checked={pinned} onChange={setPinned} label={t('groupManage.notices.pinLabel')} data-testid="group-notice-pin" />
      </div>
    </DialogFrame>
  )
}

const MUTE_PRESETS = [10, 30, 60, 360, 1440] as const

/** 禁言：预设时长（10 分钟 … 24 小时）或自定义分钟数（≥1）。 */
export function MuteSheet({
  member,
  onClose,
  onSubmit,
}: SheetProps & { member: GroupMember; onSubmit: (minutes: number) => Promise<void> }) {
  const { t } = useI18n()
  const name = member.group_nickname || member.user_nickname || member.user_id
  const [duration, setDuration] = useState('60')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const minutes = Math.max(1, Number.parseInt(duration, 10) || 1)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(minutes)
      onClose()
    } catch (err) {
      setError(errorMessage(err, t('groupManage.errors.mute')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogFrame
      title={t('groupManage.mute.title', { name })}
      onClose={onClose}
      formId="group-mute-form"
      onSubmit={(event) => void submit(event)}
      busy={busy}
      busyLabel={t('groupManage.mute.confirm')}
      submitLabel={t('groupManage.mute.confirm')}
      submitTestId="group-mute-submit"
    >
      <Text variant="callout" tone="secondary" className="hig-dialog-body-text">
        {t('groupManage.mute.description')}
      </Text>
      <div className="hig-dialog-presets">
        {MUTE_PRESETS.map((preset) => (
          <Button
            key={preset}
            size="small"
            variant={minutes === preset ? 'prominent' : 'gray'}
            onClick={() => setDuration(String(preset))}
            data-testid={`group-mute-preset-${preset}`}
          >
            {preset < 60 ? t('groupManage.mute.presetMinutes', { n: preset }) : t('groupManage.mute.presetHours', { n: preset / 60 })}
          </Button>
        ))}
      </div>
      <Field id="group-mute-duration" label={t('groupManage.mute.durationLabel')} error={error}>
        <TextField
          id="group-mute-duration"
          type="number"
          inputMode="numeric"
          min={1}
          value={duration}
          aria-label={t('groupManage.mute.durationLabel')}
          onChange={(event) => setDuration(event.target.value)}
          data-testid="group-mute-duration"
        />
      </Field>
    </DialogFrame>
  )
}
