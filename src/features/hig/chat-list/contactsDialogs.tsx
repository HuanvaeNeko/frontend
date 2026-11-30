import { useId, useState, type FormEvent, type ReactNode } from 'react'
import type { DiscoveryGroupCard } from '@/api/discovery'
import { groupsApi } from '@/features/chat/api/groups'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { useI18n } from '@/i18n/I18nProvider'
import { ApiError } from '@/lib/apiEnvelope'
import { Button, Sheet, Text, TextField, Toggle } from '../design'
import { UiSpinner, useUiToast, UserAvatar } from '../framework'
import { useText } from './text'

export type ContactsAdd = 'friend' | 'create-group' | 'join-group'

interface DialogProps {
  /** 关闭方式只有一个：由路由去掉 `?add=`，对话框本身不持有 open 状态。 */
  onClose: () => void
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

/**
 * 三个对话框共用的外壳：挂载即打开，Escape / 点遮罩 / 取消 都走 onClose。
 * 表单放在 Sheet 正文里，底部的主按钮用 `form` 属性关联到它（Enter 提交、按钮提交都走同一个 onSubmit）。
 */
export function DialogFrame({
  title,
  onClose,
  formId,
  onSubmit,
  busy,
  busyLabel,
  submitLabel,
  submitTestId,
  children,
}: {
  title: string
  onClose: () => void
  formId: string
  onSubmit: (event: FormEvent) => void
  busy: boolean
  busyLabel: string
  submitLabel: string
  submitTestId: string
  children: ReactNode
}) {
  const { t } = useI18n()
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="plain" onClick={onClose}>
            {t('chat.friendList.cancel')}
          </Button>
          <Button variant="prominent" type="submit" form={formId} disabled={busy} data-testid={submitTestId}>
            {busy ? busyLabel : submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="hig-dialog-form">
        {children}
      </form>
    </Sheet>
  )
}

/** 字段：小标题 + 控件 + 校验错误（系统红）或说明文字。 */
export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string | null; hint?: string | null; children: ReactNode }) {
  const noteId = `${id}-note`
  return (
    <div className="hig-dialog-field">
      <label className="hig-dialog-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? (
        <Text id={noteId} className="hig-dialog-error">
          {error}
        </Text>
      ) : hint ? (
        <Text id={noteId} className="hig-dialog-hint">
          {hint}
        </Text>
      ) : null}
    </div>
  )
}

function noteProps(id: string, hasNote: boolean) {
  return { 'aria-describedby': hasNote ? `${id}-note` : undefined }
}

/**
 * 添加好友：用户 ID（必填）+ 验证消息（可选）。
 * 校验规则沿用 Fluent 版：空 ID 不发请求；理由去空后为空串则不传。
 */
export function AddFriendDialog({ onClose }: DialogProps) {
  const { t } = useI18n()
  const toast = useUiToast()
  const sendFriendRequest = useFriendsStore((s) => s.sendFriendRequest)
  const [userId, setUserId] = useState('')
  const [reason, setReason] = useState('')
  const [showIdError, setShowIdError] = useState(false)
  const [sending, setSending] = useState(false)
  const formId = useId()
  const idField = useId()
  const reasonField = useId()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const id = userId.trim()
    if (!id) {
      setShowIdError(true)
      return
    }
    setSending(true)
    try {
      await sendFriendRequest(id, reason.trim() || undefined)
      toast.success(t('chat.friendList.success'), t('chat.friendList.requestSent'))
      onClose()
    } catch (err) {
      toast.error(t('chat.friendList.failed'), errorMessage(err, t('chat.friendList.requestSendFailed')))
    } finally {
      useFriendsStore.getState().clearError()
      setSending(false)
    }
  }

  return (
    <DialogFrame
      title={t('chat.friendList.addFriend')}
      onClose={onClose}
      formId={formId}
      onSubmit={(event) => void submit(event)}
      busy={sending}
      busyLabel={t('chat.friendList.sending')}
      submitLabel={t('chat.friendList.sendRequest')}
      submitTestId="add-friend-submit"
    >
      <Field id={idField} label={t('chat.friendList.userId')} error={showIdError ? t('chat.friendList.enterUserId') : null}>
        <TextField
          id={idField}
          data-testid="add-friend-id"
          value={userId}
          onChange={(event) => {
            setUserId(event.target.value)
            if (showIdError) setShowIdError(false)
          }}
          placeholder={t('chat.friendList.enterUserIdPlaceholder')}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={showIdError || undefined}
          {...noteProps(idField, showIdError)}
        />
      </Field>
      <Field id={reasonField} label={t('chat.friendList.verifyMessageOptional')}>
        <TextField
          multiline
          id={reasonField}
          data-testid="add-friend-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t('chat.friendList.verifyPlaceholder')}
        />
      </Field>
    </DialogFrame>
  )
}

/** 创建群聊：群名称（必填，≤30）+ 群描述（可选，≤200）+ 入群审核开关。 */
export function CreateGroupDialog({ onClose }: DialogProps) {
  const { t } = useI18n()
  const toast = useUiToast()
  const createGroup = useGroupStore((s) => s.createGroup)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [approval, setApproval] = useState(true)
  const [showNameError, setShowNameError] = useState(false)
  const [creating, setCreating] = useState(false)
  const formId = useId()
  const nameField = useId()
  const descField = useId()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setShowNameError(true)
      return
    }
    setCreating(true)
    try {
      await createGroup(trimmed, description.trim() || undefined, approval)
      toast.success(t('chat.groupList.success'), t('chat.groupList.createSuccess'))
      onClose()
    } catch (err) {
      toast.error(t('chat.groupList.failed'), errorMessage(err, t('chat.groupList.createFailed')))
    } finally {
      useGroupStore.getState().clearError()
      setCreating(false)
    }
  }

  return (
    <DialogFrame
      title={t('shell.list.createGroup')}
      onClose={onClose}
      formId={formId}
      onSubmit={(event) => void submit(event)}
      busy={creating}
      busyLabel={t('chat.groupList.creating')}
      submitLabel={t('chat.groupList.create')}
      submitTestId="create-group-submit"
    >
      <Field id={nameField} label={t('chat.groupList.groupNameRequired')} error={showNameError ? t('chat.groupList.enterGroupName') : null}>
        <TextField
          id={nameField}
          data-testid="create-group-name"
          value={name}
          maxLength={30}
          onChange={(event) => {
            setName(event.target.value)
            if (showNameError) setShowNameError(false)
          }}
          placeholder={t('chat.groupList.enterGroupNamePlaceholder')}
          aria-invalid={showNameError || undefined}
          {...noteProps(nameField, showNameError)}
        />
      </Field>
      <Field id={descField} label={t('chat.groupList.groupDescOptional')}>
        <TextField
          multiline
          id={descField}
          maxLength={200}
          data-testid="create-group-desc"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t('chat.groupList.groupDescPlaceholder')}
        />
      </Field>
      <div className="hig-dialog-toggle-row">
        <Text variant="subheadline" className="hig-dialog-label">
          {t('chat.groupList.joinApprovalLabel')}
        </Text>
        <Toggle data-testid="create-group-approval" checked={approval} onChange={setApproval} label={t('chat.groupList.joinApprovalLabel')} />
      </div>
      <Text variant="footnote" tone="secondary" className="hig-dialog-hint">
        {approval ? t('chat.groupList.joinApprovalRequiredDesc') : t('chat.groupList.joinApprovalOpenDesc')}
      </Text>
    </DialogFrame>
  )
}

function describeApplyError(err: unknown, fallback: string, closedSearch: string): string {
  if (err instanceof ApiError && err.status === 403) return closedSearch
  return errorMessage(err, fallback)
}

/**
 * 加入群：按完整群名或群 ID 搜索（与现网一致：后端只做精确匹配），
 * 结果卡片上「申请加入」，可附申请理由；免审核的群直接入群并刷新我的群列表。
 * 群 store 没有 joinGroup 动作，这里直接走 groupsApi，再用 loadMyGroups 收尾。
 */
export function JoinGroupDialog({ onClose }: DialogProps) {
  const { t } = useI18n()
  const text = useText()
  const toast = useUiToast()
  const [keyword, setKeyword] = useState('')
  const [results, setResults] = useState<DiscoveryGroupCard[] | null>(null)
  const [reason, setReason] = useState('')
  const [searching, setSearching] = useState(false)
  const [applying, setApplying] = useState<string | null>(null)
  const [showKeywordError, setShowKeywordError] = useState(false)
  const searchFormId = useId()
  const keywordField = useId()
  const reasonField = useId()

  const search = async (event: FormEvent) => {
    event.preventDefault()
    const key = keyword.trim()
    if (!key) {
      setShowKeywordError(true)
      return
    }
    setSearching(true)
    try {
      setResults(await groupsApi.searchGroups(key))
    } catch (err) {
      toast.error(t('chat.groupList.failed'), errorMessage(err, t('chat.groupList.searchFailed')))
    } finally {
      setSearching(false)
    }
  }

  const apply = async (card: DiscoveryGroupCard) => {
    setApplying(card.group_id)
    try {
      const result = await groupsApi.applyToJoin(card.group_id, 'search', reason.trim() || undefined)
      toast.success(t('chat.groupList.success'), result.status === 'joined' ? t('chat.groupList.joinSuccess') : t('chat.groupList.applySubmitted'))
      if (result.status === 'joined') await useGroupStore.getState().loadMyGroups()
      onClose()
    } catch (err) {
      toast.error(t('chat.groupList.failed'), describeApplyError(err, t('chat.groupList.applyFailed'), t('chat.groupList.joinClosedSearch')))
    } finally {
      setApplying(null)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={text.joinGroup}
      footer={
        <Button variant="plain" onClick={onClose}>
          {t('chat.groupList.cancel')}
        </Button>
      }
    >
      <div className="hig-dialog-form">
        <form id={searchFormId} onSubmit={(event) => void search(event)} noValidate className="hig-dialog-form">
          <Field id={keywordField} label={t('chat.groupList.searchGroup')} error={showKeywordError ? t('chat.groupList.enterGroupKeyword') : null}>
            <div className="hig-dialog-search-row">
              <TextField
                id={keywordField}
                data-testid="join-group-keyword"
                value={keyword}
                onChange={(event) => {
                  setKeyword(event.target.value)
                  if (showKeywordError) setShowKeywordError(false)
                }}
                placeholder={t('chat.groupList.enterGroupKeywordPlaceholder')}
                autoComplete="off"
                aria-invalid={showKeywordError || undefined}
                {...noteProps(keywordField, showKeywordError)}
              />
              <Button type="submit" variant="gray" data-testid="join-group-search" disabled={searching || keyword.trim() === ''}>
                {searching ? <UiSpinner size={14} /> : t('chat.groupList.search')}
              </Button>
            </div>
          </Field>
        </form>
        <div className="hig-join-results" data-testid="join-group-results" aria-live="polite">
          {results === null ? null : results.length === 0 ? (
            <Text variant="footnote" tone="secondary">
              {t('chat.groupList.noMatchedGroup')}
            </Text>
          ) : (
            <>
              {results.length > 1 ? (
                <Text variant="footnote" tone="secondary">
                  {t('chat.groupList.matchedGroupCount', { count: results.length })}
                </Text>
              ) : null}
              <ul className="hig-join-list">
                {results.map((card) => (
                  <li key={card.group_id} className="hig-join-card" data-testid={`join-group-card-${card.group_id}`}>
                    <UserAvatar name={card.group_name} src={card.avatar_url} size={28} />
                    <span className="hig-join-card-main">
                      <Text variant="subheadline" className="hig-truncate" style={{ fontWeight: 600 }}>
                        {card.group_name}
                      </Text>
                      <span className="hig-join-card-meta">
                        <Text variant="footnote" tone="secondary">
                          {t('chat.groupList.memberCount', { count: card.member_count })}
                        </Text>
                        <span className="hig-badge" data-variant="neutral">
                          {card.join_approval_required ? t('chat.groupList.needApproval') : t('chat.groupList.noApproval')}
                        </span>
                      </span>
                    </span>
                    {card.is_member ? (
                      <Text variant="footnote" tone="secondary">
                        {t('chat.groupList.alreadyMember')}
                      </Text>
                    ) : (
                      <Button size="small" variant="gray" disabled={applying !== null} onClick={() => void apply(card)}>
                        {applying === card.group_id ? <UiSpinner size={14} /> : t('chat.groupList.applyJoin')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <Field id={reasonField} label={t('chat.groupList.applyReason')}>
          <TextField
            multiline
            id={reasonField}
            maxLength={100}
            data-testid="join-group-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('chat.groupList.applyReasonPlaceholder')}
          />
        </Field>
      </div>
    </Sheet>
  )
}
