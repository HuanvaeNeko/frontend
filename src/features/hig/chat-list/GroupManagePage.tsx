import { Camera, Check, ChevronLeft, Crown, Ellipsis, Megaphone, MessageCircle, RefreshCw, Shield, UserMinus, UserPlus, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { isUploadSessionExpired } from '@/api/storage'
import { useShellFold } from '@/components/shell/useShellFold'
import { useAuthStore } from '@/features/auth/store/authStore'
import {
  groupsApi,
  type Group,
  type GroupMember,
  type GroupNotice,
  type InviteResult,
  type JoinPolicy,
  type JoinRequest,
  type MemberRole,
  type SearchScope,
  type ShareScope,
} from '@/features/chat/api/groups'
import { groupConversationId } from '@/features/chat/lib/conversationId'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { useI18n } from '@/i18n/I18nProvider'
import { ApiError } from '@/lib/apiEnvelope'
import { useRouter } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { Button, Glyph, IconButton, Menu, Row, Section, SectionFooter, SectionHeader, SegmentedControl, Text, Toggle, useConfirm, type MenuItem } from '../design'
import { UiEmptyPane, UiPaneLoading, UiSpinner, UserAvatar, uiChatPath, useUiToast } from '../framework'
import { SettingsColumn, SettingsHeader } from '../settings/SettingsFrame'
import { GroupTextSheet, InviteSheet, MuteSheet, NoticeSheet, type NoticeDraft } from './groupManageDialogs'
import { useText } from './text'
import './chatList.css'

const ROLE_LABEL = { owner: 'shell.contacts.roleOwner', admin: 'shell.contacts.roleAdmin', member: 'shell.contacts.roleMember' } as const

const SHARE_SCOPES: readonly { value: ShareScope; label: string }[] = [
  { value: 'all_members', label: 'groupManage.policy.scopeAllMembers' },
  { value: 'admins', label: 'groupManage.policy.scopeAdmins' },
  { value: 'owner_only', label: 'groupManage.policy.scopeOwnerOnly' },
]
const SEARCH_SCOPES: readonly { value: SearchScope; label: string }[] = [
  { value: 'everyone', label: 'groupManage.policy.searchEveryone' },
  { value: 'admins', label: 'groupManage.policy.searchAdmins' },
  { value: 'owner_only', label: 'groupManage.policy.searchOwnerOnly' },
]

type SheetState = { kind: 'name' } | { kind: 'description' } | { kind: 'invite' } | { kind: 'notice' } | { kind: 'mute'; member: GroupMember }

function describe(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

/** 禁言有效期未过 */
function isMuted(member: GroupMember): boolean {
  return member.muted_until !== null && new Date(member.muted_until).getTime() > Date.now()
}

function memberName(member: GroupMember): string {
  return member.group_nickname || member.user_nickname || member.user_id
}

/**
 * 群管理页（旧 GroupManagement 的 HIG 版）：基本信息、入群与可见性（仅群主）、成员、公告、入群申请、退出 / 解散。
 * 权限判断与旧版一致：isOwner / isAdmin 看自己在成员表里的角色；
 * 管理员不能操作管理员，只有群主能设 / 撤管理员、转让群主、解散；管理员审批入群申请还要群开了 admin_can_approve。
 * 群 store 没有这些动作（除了 updateGroup / loadMyGroups），所以和旧组件一样直接调 groupsApi。
 */
export function GroupManagePage({ groupId }: { groupId: string }) {
  const { t } = useI18n()
  const text = useText()
  const toast = useUiToast()
  const router = useRouter()
  const fold = useShellFold()
  const { confirm, dialog } = useConfirm()
  const me = useAuthStore((s) => s.user?.user_id)

  const [group, setGroup] = useState<Group | null>(null)
  const [groupError, setGroupError] = useState<string | null>(null)
  const [members, setMembers] = useState<GroupMember[] | null>(null)
  const [membersError, setMembersError] = useState<string | null>(null)
  const [notices, setNotices] = useState<GroupNotice[] | null>(null)
  const [noticesError, setNoticesError] = useState<string | null>(null)
  const [joinRequests, setJoinRequests] = useState<JoinRequest[] | null>(null)
  const [requestsError, setRequestsError] = useState<string | null>(null)
  const [requestsLoading, setRequestsLoading] = useState(false)
  const [processingRequest, setProcessingRequest] = useState<string | null>(null)
  const [operating, setOperating] = useState(false)
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const ok = (title: string, body?: string) => toast.success(title, body)
  const fail = (title: string, body: string) => toast.error(title, body)

  const loadGroup = useCallback(async () => {
    try {
      const g = await groupsApi.getGroupDetail(groupId)
      setGroup(g)
      setGroupError(null)
    } catch (err) {
      setGroupError(describe(err, t('groupManage.info.loadFailed')))
    }
  }, [groupId, t])

  const loadMembers = useCallback(async () => {
    try {
      const { members: list } = await groupsApi.getMembers(groupId)
      setMembers(list)
      setMembersError(null)
    } catch (err) {
      setMembersError(describe(err, t('groupManage.members.loadFailed')))
    }
  }, [groupId, t])

  const loadNotices = useCallback(async () => {
    try {
      const list = await groupsApi.getNotices(groupId)
      setNotices(list)
      setNoticesError(null)
    } catch (err) {
      setNoticesError(describe(err, t('groupManage.notices.loadFailed')))
    }
  }, [groupId, t])

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true)
    try {
      const list = await groupsApi.getJoinRequests(groupId)
      setJoinRequests(list)
      setRequestsError(null)
    } catch (err) {
      setRequestsError(describe(err, t('groupManage.requests.loadFailed')))
    } finally {
      setRequestsLoading(false)
    }
  }, [groupId, t])

  useEffect(() => {
    void loadGroup()
    void loadMembers()
    void loadNotices()
  }, [loadGroup, loadMembers, loadNotices])

  const myMember = members?.find((m) => m.user_id === me)
  const myRole: MemberRole | undefined = myMember?.role
  const isOwner = myRole === 'owner'
  const isAdmin = isOwner || myRole === 'admin'
  // 管理员只有在群开了 admin_can_approve 时才能审批；群资料没加载出来时不放行（同旧版，不兜底成 true）
  const canApproveJoinRequests = isOwner || (isAdmin && group?.admin_can_approve === true)

  useEffect(() => {
    if (!canApproveJoinRequests) {
      setJoinRequests(null)
      setRequestsError(null)
      return
    }
    void loadRequests()
  }, [canApproveJoinRequests, loadRequests])

  /** 群名称 / 群简介：走 store 的 updateGroup（成功后会顺手刷新我的群列表）。失败时 store 会写共享 error，这里立刻清掉，错误只显示在 Sheet 里。 */
  const updateGroupField = async (updates: { group_name?: string; group_description?: string }, successTitle: string, fallback: string) => {
    try {
      await useGroupStore.getState().updateGroup(groupId, updates)
    } catch (err) {
      throw new Error(describe(err, fallback))
    } finally {
      useGroupStore.getState().clearError()
    }
    setGroup((prev) => (prev ? { ...prev, ...updates } : prev))
    ok(successTitle)
  }

  const rename = (name: string) => updateGroupField({ group_name: name }, t('groupManage.info.nameUpdated'), t('groupManage.info.nameUpdateFailed'))

  const saveDescription = (description: string) =>
    updateGroupField({ group_description: description }, t('groupManage.info.descriptionUpdated'), t('groupManage.info.descriptionUpdateFailed'))

  /** 换群头像：上传接口按群记头像；同一文件可重复选（选完就清空 input）。 */
  const changeAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setOperating(true)
    try {
      const result = await groupsApi.uploadGroupAvatar(groupId, file)
      setGroup((prev) => (prev ? { ...prev, group_avatar_url: result.file_url } : prev))
      void useGroupStore.getState().loadMyGroups()
      ok(t('groupManage.info.avatarUpdated'))
    } catch (err) {
      const body = isUploadSessionExpired(err)
        ? t('groupManage.info.avatarSessionTaken', { message: describe(err, '') })
        : describe(err, t('groupManage.info.avatarUploadFailed'))
      fail(t('groupManage.info.avatarUploadFailed'), body)
    } finally {
      setOperating(false)
    }
  }

  /** 入群与可见性：只发改动的那一项，成功后用返回的完整策略覆盖本地（同旧版）。 */
  const updatePolicy = async (patch: Partial<JoinPolicy>) => {
    try {
      const policy = await groupsApi.updateJoinPolicy(groupId, patch)
      setGroup((prev) => (prev ? { ...prev, ...policy } : prev))
      ok(t('groupManage.policy.updated'))
    } catch (err) {
      fail(t('groupManage.errors.updateJoinPolicy'), describe(err, t('groupManage.errors.updateJoinPolicy')))
    }
  }

  const describeApprovalError = (err: unknown) =>
    err instanceof ApiError && err.status === 403 ? t('groupManage.requests.noPermission') : describe(err, t('groupManage.actionFailed'))

  const decideRequest = async (requestId: string, action: 'approveJoinRequest' | 'rejectJoinRequest') => {
    setProcessingRequest(requestId)
    try {
      await groupsApi[action](groupId, requestId)
      ok(t('chat.groupList.success'), t(action === 'approveJoinRequest' ? 'groupManage.requests.approved' : 'groupManage.requests.rejected'))
      setJoinRequests((prev) => (prev ? prev.filter((r) => r.request_id !== requestId) : prev))
      if (action === 'approveJoinRequest') {
        void loadMembers()
        void loadGroup()
      }
    } catch (err) {
      fail(t('chat.groupList.error'), describeApprovalError(err))
    } finally {
      setProcessingRequest(null)
    }
  }

  /** 成员操作通用壳：成功 / 失败都弹 toast，返回是否成功。 */
  const run = async (fn: () => Promise<unknown>, successBody: string, errorBody: string): Promise<boolean> => {
    setOperating(true)
    try {
      await fn()
      ok(t('chat.groupList.success'), successBody)
      return true
    } catch (err) {
      fail(t('chat.groupList.error'), describe(err, errorBody))
      return false
    } finally {
      setOperating(false)
    }
  }

  const unmute = async (member: GroupMember) => {
    if (await run(() => groupsApi.unmuteMember(groupId, member.user_id), t('groupManage.members.unmuted'), t('groupManage.actionFailed'))) void loadMembers()
  }

  const mute = async (member: GroupMember, minutes: number) => {
    try {
      await groupsApi.muteMember(groupId, member.user_id, minutes)
    } catch (err) {
      throw new Error(describe(err, t('groupManage.errors.mute')))
    }
    ok(t('chat.groupList.success'), t('groupManage.members.muted', { minutes }))
    await loadMembers()
  }

  const setAdmin = async (member: GroupMember) => {
    if (await run(() => groupsApi.setAdmin(groupId, member.user_id), t('groupManage.members.adminSet'), t('groupManage.actionFailed'))) void loadMembers()
  }

  const removeAdmin = async (member: GroupMember) => {
    if (await run(() => groupsApi.removeAdmin(groupId, member.user_id), t('groupManage.members.adminRemoved'), t('groupManage.actionFailed'))) void loadMembers()
  }

  const transferOwner = async (member: GroupMember) => {
    const yes = await confirm({ title: text.group.transferOwner, message: t('groupManage.members.transferConfirm', { name: memberName(member) }), destructive: true })
    if (!yes) return
    if (await run(() => groupsApi.transferOwner(groupId, member.user_id), t('groupManage.members.transferred'), t('groupManage.members.transferFailed'))) {
      void loadMembers()
      void loadGroup()
    }
  }

  const removeMember = async (member: GroupMember) => {
    const yes = await confirm({ title: text.group.removeMember, message: t('groupManage.members.removeConfirm', { name: memberName(member) }), destructive: true })
    if (!yes) return
    if (await run(() => groupsApi.removeMember(groupId, member.user_id), t('groupManage.members.removed'), t('groupManage.members.removeFailed'))) {
      void loadMembers()
      void loadGroup()
    }
  }

  /** 邀请：按用户 ID 批量；全部成功 / 全部失败 / 部分成功三种 toast（同旧版）。请求本身抛错时向上抛，Sheet 里显示。 */
  const invite = async (userIds: string[]) => {
    let results: InviteResult[]
    try {
      const res = await groupsApi.inviteMembers(groupId, userIds)
      results = res.results
    } catch (err) {
      throw new Error(describe(err, t('groupManage.invite.failed')))
    }
    const separator = t('groupManage.invite.resultSeparator')
    const row = (r: InviteResult) => t('groupManage.invite.resultRow', { user: r.user_id, message: r.message })
    const failedRows = results.filter((r) => !r.success)
    const okCount = results.length - failedRows.length
    if (failedRows.length === 0) ok(t('chat.groupList.success'), results.map(row).join(separator))
    else if (okCount === 0) fail(t('groupManage.invite.failed'), results.map(row).join(separator))
    else fail(t('groupManage.invite.partial', { ok: okCount, failed: failedRows.length }), failedRows.map(row).join(separator))
    void loadMembers()
  }

  const createNotice = async (draft: NoticeDraft) => {
    try {
      await groupsApi.createNotice(groupId, { title: draft.title, content: draft.content, is_pinned: draft.isPinned })
    } catch (err) {
      throw new Error(describe(err, t('groupManage.notices.publishFailed')))
    }
    ok(t('chat.groupList.success'), t('groupManage.notices.published'))
    await loadNotices()
  }

  const togglePin = async (notice: GroupNotice) => {
    if (await run(() => groupsApi.updateNotice(groupId, notice.id, { is_pinned: !notice.is_pinned }), t('groupManage.notices.published'), t('groupManage.errors.updateNotice'))) {
      void loadNotices()
    }
  }

  const deleteNotice = async (notice: GroupNotice) => {
    const yes = await confirm({ title: text.delete, message: t('groupManage.notices.deleteConfirm'), destructive: true })
    if (!yes) return
    if (await run(() => groupsApi.deleteNotice(groupId, notice.id), t('groupManage.notices.deleted'), t('groupManage.notices.deleteFailed'))) void loadNotices()
  }

  /** 退出 / 解散：确认后调接口，刷新群列表，回到联系人页。 */
  const leaveOrDisband = async (kind: 'leave' | 'disband') => {
    const isLeave = kind === 'leave'
    const yes = await confirm({
      title: t(isLeave ? 'groupManage.danger.leaveTitle' : 'groupManage.danger.disbandTitle'),
      message: t(isLeave ? 'groupManage.danger.leaveDesc' : 'groupManage.danger.disbandDesc'),
      confirmLabel: t(isLeave ? 'groupManage.danger.leaveConfirm' : 'groupManage.danger.disbandConfirm'),
      cancelLabel: t('chat.groupList.cancel'),
      destructive: true,
    })
    if (!yes) return
    setOperating(true)
    try {
      if (isLeave) await groupsApi.leaveGroup(groupId)
      else await groupsApi.disbandGroup(groupId)
      ok(t(isLeave ? 'groupManage.danger.left' : 'groupManage.danger.disbanded'))
    } catch (err) {
      fail(t(isLeave ? 'groupManage.errors.leave' : 'groupManage.errors.disband'), describe(err, t(isLeave ? 'groupManage.errors.leave' : 'groupManage.errors.disband')))
      return
    } finally {
      setOperating(false)
    }
    try {
      await useGroupStore.getState().loadMyGroups()
    } catch {
      // 列表刷新失败不影响退出 / 解散的结果
    }
    router.replace(ROUTES.app.contacts)
  }

  const openChat = () => router.push(uiChatPath(groupConversationId(groupId)))

  if (group === null) {
    if (groupError) {
      return (
        <div className="hig-contacts hig-detail">
          <SettingsHeader title={text.group.manage} />
          <UiEmptyPane title={t('groupManage.info.loadFailed')} action={<Button variant="gray" onClick={() => void loadGroup()}>{t('chat.groupList.retry')}</Button>}>
            <Text variant="callout" tone="secondary">{groupError}</Text>
          </UiEmptyPane>
          {dialog}
        </div>
      )
    }
    return (
      <div className="hig-contacts hig-detail">
        <SettingsHeader title={text.group.manage} />
        <UiPaneLoading label={t('shell.list.loading')} />
      </div>
    )
  }

  const memberItems = (member: GroupMember): MenuItem[] => {
    const muted = isMuted(member)
    const items: MenuItem[] = [
      muted
        ? { id: 'unmute', label: text.group.unmute, icon: <Glyph icon={Volume2} size={17} /> }
        : { id: 'mute', label: text.group.mute, icon: <Glyph icon={VolumeX} size={17} /> },
    ]
    if (isOwner) {
      items.push(
        member.role === 'admin'
          ? { id: 'removeAdmin', label: text.group.removeAdmin, icon: <Glyph icon={Shield} size={17} /> }
          : { id: 'setAdmin', label: text.group.setAdmin, icon: <Glyph icon={Shield} size={17} /> },
        { id: 'transfer', label: text.group.transferOwner, icon: <Glyph icon={Crown} size={17} /> },
      )
    }
    items.push({ id: 'remove', label: text.group.removeMember, icon: <Glyph icon={UserMinus} size={17} />, destructive: true })
    return items
  }

  const onMemberAction = (member: GroupMember, id: string) => {
    switch (id) {
      case 'unmute':
        void unmute(member)
        break
      case 'mute':
        setSheet({ kind: 'mute', member })
        break
      case 'setAdmin':
        void setAdmin(member)
        break
      case 'removeAdmin':
        void removeAdmin(member)
        break
      case 'transfer':
        void transferOwner(member)
        break
      case 'remove':
        void removeMember(member)
        break
    }
  }

  return (
    <div className="hig-contacts hig-detail" data-testid="group-detail">
      <SettingsHeader
        title={text.group.manage}
        tools={
          fold === 'phone' ? (
            // 手机返回键回联系人列表对应分区（push，不走 history.back：深链 / 刷新时历史里没有列表）
            <IconButton label={text.back} data-testid="group-detail-back" onClick={() => router.push(`${ROUTES.app.contacts}?tab=groups`)}>
              <Glyph icon={ChevronLeft} size={20} />
            </IconButton>
          ) : undefined
        }
      />
      <div className="hig-pane-body">
        <SettingsColumn>
          <div className="hig-detail-hero">
            {isAdmin ? (
              <button
                type="button"
                className="hig-detail-avatar"
                aria-label={text.changeAvatar}
                disabled={operating}
                onClick={() => fileInputRef.current?.click()}
                data-testid="group-avatar-button"
              >
                <UserAvatar name={group.group_name} src={group.group_avatar_url} size={96} />
                <span className="hig-detail-avatar-badge">
                  {operating ? <UiSpinner size={16} /> : <Glyph icon={Camera} size={17} />}
                </span>
              </button>
            ) : (
              <UserAvatar name={group.group_name} src={group.group_avatar_url} size={96} />
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => void changeAvatar(event)}
              data-testid="group-avatar-input"
            />
            <Text as="h2" variant="title1" className="hig-detail-name">
              <span data-testid="group-detail-name">{group.group_name}</span>
            </Text>
            <Text variant="subheadline" tone="secondary">
              {t('chat.groupList.memberCount', { count: group.member_count ?? members?.length ?? 0 })} ·{' '}
              {t(group.status === 'disbanded' ? 'groupManage.info.statusDisbanded' : 'groupManage.info.statusActive')}
            </Text>
            {group.group_description ? (
              <Text as="p" variant="callout" tone="secondary" className="hig-detail-bio">
                {group.group_description}
              </Text>
            ) : null}
          </div>

          <div className="hig-detail-actions">
            <Button variant="prominentGlass" size="large" onClick={openChat} data-testid="group-detail-message">
              <Glyph icon={MessageCircle} size={20} />
              {t('shell.contacts.message')}
            </Button>
          </div>

          <SectionHeader>{t('groupManage.tabs.info')}</SectionHeader>
          <Section data-testid="group-detail-info">
            <Row
              title={text.groupName}
              subtitle={group.group_name}
              chevron={isAdmin}
              onClick={isAdmin ? () => setSheet({ kind: 'name' }) : undefined}
              data-testid="group-detail-name-row"
            />
            <Row
              title={t('groupManage.info.description')}
              subtitle={group.group_description || t('groupManage.info.noDescription')}
              chevron={isAdmin}
              onClick={isAdmin ? () => setSheet({ kind: 'description' }) : undefined}
              data-testid="group-detail-description"
            />
            <Row title={t('groupManage.info.groupId')} subtitle={group.group_id} chevron={false} />
            {group.created_at ? (
              <Row title={t('groupManage.info.createdAt')} subtitle={new Date(group.created_at).toLocaleDateString()} chevron={false} />
            ) : null}
            <Row
              title={t('groupManage.info.joinMethod')}
              subtitle={t(group.join_approval_required ? 'groupManage.info.joinNeedsApproval' : 'groupManage.info.joinDirect')}
              chevron={false}
            />
          </Section>

          {isOwner ? (
            <>
              <SectionHeader>{t('groupManage.policy.title')}</SectionHeader>
              <Section data-testid="group-detail-policy">
                <Row
                  title={t('groupManage.policy.requireApproval')}
                  subtitle={t('groupManage.policy.requireApprovalHint')}
                  chevron={false}
                  accessory={
                    <Toggle
                      checked={group.join_approval_required}
                      onChange={(checked) => void updatePolicy({ join_approval_required: checked })}
                      label={t('groupManage.policy.requireApproval')}
                      data-testid="group-policy-approval"
                    />
                  }
                />
                <Row
                  title={t('groupManage.policy.adminCanApprove')}
                  subtitle={t('groupManage.policy.adminCanApproveHint')}
                  chevron={false}
                  accessory={
                    <Toggle
                      checked={group.admin_can_approve}
                      onChange={(checked) => void updatePolicy({ admin_can_approve: checked })}
                      label={t('groupManage.policy.adminCanApprove')}
                      data-testid="group-policy-admin-approve"
                    />
                  }
                />
              </Section>
              <SectionHeader>{t('groupManage.policy.scopesTitle')}</SectionHeader>
              <Section>
                <Row
                  title={t('groupManage.policy.cardShareScope')}
                  chevron={false}
                  className="hig-detail-segment-row"
                  accessory={
                    <SegmentedControl<ShareScope>
                      label={t('groupManage.policy.cardShareScope')}
                      options={SHARE_SCOPES.map((o) => ({ value: o.value, label: t(o.label) }))}
                      value={group.card_share_scope}
                      onChange={(value) => void updatePolicy({ card_share_scope: value })}
                    />
                  }
                />
                <Row
                  title={t('groupManage.policy.qrShowScope')}
                  chevron={false}
                  className="hig-detail-segment-row"
                  accessory={
                    <SegmentedControl<ShareScope>
                      label={t('groupManage.policy.qrShowScope')}
                      options={SHARE_SCOPES.map((o) => ({ value: o.value, label: t(o.label) }))}
                      value={group.qr_show_scope}
                      onChange={(value) => void updatePolicy({ qr_show_scope: value })}
                    />
                  }
                />
                <Row
                  title={t('groupManage.policy.searchScope')}
                  chevron={false}
                  className="hig-detail-segment-row"
                  accessory={
                    <SegmentedControl<SearchScope>
                      label={t('groupManage.policy.searchScope')}
                      options={SEARCH_SCOPES.map((o) => ({ value: o.value, label: t(o.label) }))}
                      value={group.search_scope}
                      onChange={(value) => void updatePolicy({ search_scope: value })}
                    />
                  }
                />
              </Section>
              <SectionHeader>{t('groupManage.policy.channelsTitle')}</SectionHeader>
              <Section>
                <Row
                  title={t('groupManage.policy.allowQr')}
                  chevron={false}
                  accessory={
                    <Toggle
                      checked={group.allow_join_via_qr}
                      onChange={(checked) => void updatePolicy({ allow_join_via_qr: checked })}
                      label={t('groupManage.policy.allowQr')}
                      data-testid="group-policy-qr"
                    />
                  }
                />
                <Row
                  title={t('groupManage.policy.allowSearch')}
                  chevron={false}
                  accessory={
                    <Toggle
                      checked={group.allow_join_via_search}
                      onChange={(checked) => void updatePolicy({ allow_join_via_search: checked })}
                      label={t('groupManage.policy.allowSearch')}
                      data-testid="group-policy-search"
                    />
                  }
                />
                <Row
                  title={t('groupManage.policy.allowReferral')}
                  subtitle={t('groupManage.policy.allowReferralHint')}
                  chevron={false}
                  accessory={
                    <Toggle
                      checked={group.allow_join_via_referral}
                      onChange={(checked) => void updatePolicy({ allow_join_via_referral: checked })}
                      label={t('groupManage.policy.allowReferral')}
                      data-testid="group-policy-referral"
                    />
                  }
                />
              </Section>
            </>
          ) : null}

          <SectionHeader>{t('groupManage.tabs.members')}</SectionHeader>
          <Section data-testid="group-detail-members">
            {isAdmin ? (
              <Row
                title={t('groupManage.members.invite')}
                icon={<Glyph icon={UserPlus} size={20} />}
                iconColor="var(--tint)"
                onClick={() => setSheet({ kind: 'invite' })}
                data-testid="group-invite-open"
              />
            ) : null}
            {members === null && !membersError ? <StateRow loading label={t('shell.list.loading')} /> : null}
            {membersError ? (
              <Row
                title={t('groupManage.members.loadFailed')}
                subtitle={membersError}
                chevron={false}
                accessory={
                  <Button size="small" variant="gray" onClick={() => void loadMembers()}>
                    {t('chat.groupList.retry')}
                  </Button>
                }
              />
            ) : null}
            {members && members.length === 0 ? (
              <SectionFooter>
                <Text variant="footnote" tone="secondary">{t('groupManage.members.empty')}</Text>
              </SectionFooter>
            ) : null}
            {members?.map((member) => {
              const canAct = isAdmin && member.user_id !== me && member.role !== 'owner' && (isOwner || member.role !== 'admin')
              const muted = isMuted(member)
              return (
                <Row
                  key={member.user_id}
                  data-testid={`group-member-${member.user_id}`}
                  leading={<UserAvatar name={memberName(member)} src={member.user_avatar_url} size={36} />}
                  title={
                    <span className="hig-detail-member-name">
                      <span className="hig-truncate">{memberName(member)}</span>
                      {member.role === 'owner' ? <Glyph icon={Crown} size={17} className="hig-detail-role-icon" /> : null}
                      {member.role === 'admin' ? <Glyph icon={Shield} size={17} className="hig-detail-role-icon" /> : null}
                      {muted ? <Glyph icon={VolumeX} size={17} className="hig-detail-muted-icon" /> : null}
                    </span>
                  }
                  subtitle={`@${member.user_id} · ${t(ROLE_LABEL[member.role])}`}
                  chevron={false}
                  accessory={
                    canAct ? (
                      <Menu items={memberItems(member)} onSelect={(id) => onMemberAction(member, id)} align="end">
                        {({ toggle, triggerProps }) => (
                          <IconButton label={text.group.more} onClick={toggle} {...triggerProps} disabled={operating} data-testid={`group-member-menu-${member.user_id}`}>
                            <Glyph icon={Ellipsis} size={20} />
                          </IconButton>
                        )}
                      </Menu>
                    ) : null
                  }
                />
              )
            })}
          </Section>

          <SectionHeader>{t('groupManage.tabs.notices')}</SectionHeader>
          <Section data-testid="group-detail-notices">
            {isAdmin ? (
              <Row
                title={t('groupManage.notices.create')}
                icon={<Glyph icon={Megaphone} size={20} />}
                iconColor="var(--tint)"
                onClick={() => setSheet({ kind: 'notice' })}
                data-testid="group-notice-create"
              />
            ) : null}
            {notices === null && !noticesError ? <StateRow loading label={t('shell.list.loading')} /> : null}
            {noticesError ? (
              <Row
                title={t('groupManage.notices.loadFailed')}
                subtitle={noticesError}
                chevron={false}
                accessory={
                  <Button size="small" variant="gray" onClick={() => void loadNotices()}>
                    {t('chat.groupList.retry')}
                  </Button>
                }
              />
            ) : null}
            {notices && notices.length === 0 ? (
              <SectionFooter>
                <Text variant="footnote" tone="secondary">{t('groupManage.notices.empty')}</Text>
              </SectionFooter>
            ) : null}
            {notices?.map((notice) => (
              <Row
                key={notice.id}
                data-testid={`group-notice-${notice.id}`}
                className="hig-detail-notice"
                title={notice.title}
                subtitle={
                  <span className="hig-detail-notice-body">
                    {notice.content}
                    <span className="hig-detail-notice-meta">
                      {notice.publisher_nickname} · {new Date(notice.published_at).toLocaleDateString()}
                    </span>
                  </span>
                }
                chevron={false}
                accessory={
                  isAdmin ? (
                    <>
                      <Toggle
                        checked={notice.is_pinned}
                        onChange={() => void togglePin(notice)}
                        label={text.group.pin}
                        data-testid={`group-notice-pin-${notice.id}`}
                      />
                      <Menu
                        items={[{ id: 'delete', label: text.delete, icon: <Glyph icon={UserMinus} size={17} />, destructive: true }]}
                        onSelect={() => void deleteNotice(notice)}
                        align="end"
                      >
                        {({ toggle, triggerProps }) => (
                          <IconButton label={text.group.more} onClick={toggle} {...triggerProps} data-testid={`group-notice-menu-${notice.id}`}>
                            <Glyph icon={Ellipsis} size={20} />
                          </IconButton>
                        )}
                      </Menu>
                    </>
                  ) : notice.is_pinned ? (
                    <span className="hig-badge" data-variant="tint">{t('groupManage.notices.pinned')}</span>
                  ) : null
                }
              />
            ))}
          </Section>

          {canApproveJoinRequests ? (
            <>
              <SectionHeader>{t('groupManage.tabs.requests')}</SectionHeader>
              <Section data-testid="group-detail-requests">
                <Row
                  title={t('groupManage.requests.pendingTitle')}
                  subtitle={joinRequests && joinRequests.length > 0 ? t('shell.contacts.memberCount', { n: joinRequests.length }) : undefined}
                  chevron={false}
                  accessory={
                    <IconButton
                      label={t('chat.groupList.refresh')}
                      onClick={() => void loadRequests()}
                      disabled={requestsLoading}
                      data-testid="group-requests-refresh"
                    >
                      <Glyph icon={RefreshCw} size={20} />
                    </IconButton>
                  }
                />
                {requestsLoading && joinRequests === null ? <StateRow loading label={t('shell.list.loading')} /> : null}
                {requestsError ? (
                  <Row
                    title={t('groupManage.requests.loadFailed')}
                    subtitle={requestsError}
                    chevron={false}
                    accessory={
                      <Button size="small" variant="gray" onClick={() => void loadRequests()}>
                        {t('chat.groupList.retry')}
                      </Button>
                    }
                  />
                ) : null}
                {joinRequests && joinRequests.length === 0 ? (
                  <SectionFooter>
                    <Text variant="footnote" tone="secondary">{t('groupManage.requests.empty')}</Text>
                  </SectionFooter>
                ) : null}
                {joinRequests?.map((request) => {
                  const typeLine =
                    request.request_type === 'search_apply'
                      ? t('groupManage.requests.appliedAt', { time: new Date(request.created_at).toLocaleString() })
                      : t('groupManage.requests.invitedAt', {
                          status: t(request.user_accepted ? 'groupManage.requests.invitedAccepted' : 'groupManage.requests.invitedPending'),
                          time: new Date(request.created_at).toLocaleString(),
                        })
                  return (
                    <Row
                      key={request.request_id}
                      data-testid={`group-request-${request.request_id}`}
                      className="hig-contacts-request"
                      leading={<UserAvatar name={request.user_nickname ?? request.user_id} src={request.user_avatar_url} size={36} />}
                      title={request.user_nickname ?? request.user_id}
                      subtitle={
                        <span className="hig-contacts-request-sub">
                          <span>@{request.user_id}</span>
                          {request.message ? <span>{request.message}</span> : null}
                          <span>{typeLine}</span>
                        </span>
                      }
                      chevron={false}
                      accessory={
                        <span className="hig-requests-actions">
                          <Button
                            size="small"
                            variant="prominent"
                            disabled={processingRequest !== null}
                            onClick={() => void decideRequest(request.request_id, 'approveJoinRequest')}
                            data-testid={`group-request-approve-${request.request_id}`}
                          >
                            <Glyph icon={Check} size={17} />
                            {t('chat.friendList.approve')}
                          </Button>
                          <Button
                            size="small"
                            variant="gray"
                            disabled={processingRequest !== null}
                            onClick={() => void decideRequest(request.request_id, 'rejectJoinRequest')}
                            data-testid={`group-request-reject-${request.request_id}`}
                          >
                            {t('chat.friendList.reject')}
                          </Button>
                        </span>
                      }
                    />
                  )
                })}
              </Section>
            </>
          ) : null}

          <SectionHeader>{t('groupManage.danger.title')}</SectionHeader>
          <Section data-testid="group-detail-danger">
            <Row
              title={t('groupManage.danger.leave')}
              subtitle={t('groupManage.danger.leaveDesc')}
              chevron={false}
              accessory={
                <Button size="small" variant="gray" destructive disabled={operating} onClick={() => void leaveOrDisband('leave')} data-testid="group-leave">
                  {t('groupManage.danger.leave')}
                </Button>
              }
            />
            {isOwner ? (
              <Row
                title={t('groupManage.danger.disband')}
                subtitle={t('groupManage.danger.disbandDesc')}
                chevron={false}
                accessory={
                  <Button size="small" variant="gray" destructive disabled={operating} onClick={() => void leaveOrDisband('disband')} data-testid="group-disband">
                    {t('groupManage.danger.disband')}
                  </Button>
                }
              />
            ) : null}
          </Section>
        </SettingsColumn>
      </div>

      {sheet?.kind === 'name' ? (
        <GroupTextSheet
          title={text.group.rename}
          label={text.groupName}
          placeholder={t('chat.groupList.enterGroupNamePlaceholder')}
          initial={group.group_name}
          submitLabel={t('shell.contacts.save')}
          submitTestId="group-name-submit"
          onSubmit={rename}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'description' ? (
        <GroupTextSheet
          title={text.group.editDescription}
          label={t('groupManage.info.description')}
          placeholder={t('groupManage.info.descriptionPlaceholder')}
          initial={group.group_description ?? ''}
          multiline
          submitLabel={t('shell.contacts.save')}
          submitTestId="group-description-submit"
          onSubmit={saveDescription}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'invite' ? <InviteSheet onInvite={invite} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'notice' ? <NoticeSheet onSubmit={createNotice} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'mute' ? <MuteSheet member={sheet.member} onSubmit={(minutes) => mute(sheet.member, minutes)} onClose={() => setSheet(null)} /> : null}
      {dialog}
    </div>
  )
}

/** 列表里的状态行：加载中（转圈）/ 其它说明文字。 */
function StateRow({ loading, label }: { loading?: boolean; label: string }) {
  return (
    <SectionFooter>
      <span className="hig-detail-state">
        {loading ? <UiSpinner size={16} /> : null}
        <Text variant="footnote" tone="secondary">{label}</Text>
      </span>
    </SectionFooter>
  )
}
