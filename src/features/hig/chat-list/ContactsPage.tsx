import { Ban, Check, ChevronRight, LogIn, MessageCircle, RefreshCw, UserMinus, UserPlus, Users, X } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Friend, PendingRequest, SentRequest } from '@/features/chat/api/friends'
import { groupsApi, type GroupInvitation, type MyGroup, type SentJoinRequest } from '@/features/chat/api/groups'
import { ApiError } from '@/lib/apiEnvelope'
import { friendConversationId, groupConversationId } from '@/features/chat/lib/conversationId'
import { friendDisplayName } from '@/features/chat/lib/friendName'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter, useSearchParams } from '@/lib/navigation'
import { contactFriendPath, contactGroupPath } from '@/lib/routes'
import { Alert, Button, Glyph, IconButton, Menu, Row, SearchField, Section, SectionFooter, SectionHeader, SegmentedControl, Text, Toolbar, ToolbarFlex, type MenuItem } from '../design'
import { UI_ROUTES, UiEmptyPane, UiPaneLoading, UiSpinner, uiChatPath, useUiToast, UserAvatar } from '../framework'
import { AddFriendDialog, type ContactsAdd, CreateGroupDialog, errorMessage, JoinGroupDialog } from './contactsDialogs'
import { useRowMenuTrigger } from './rowMenu'
import { useText } from './text'
import './chatList.css'

type ContactsTab = 'friends' | 'groups' | 'requests'

const ROW_ANCHOR = { display: 'flex', width: '100%', minWidth: 0 } as const

function tabFrom(params: URLSearchParams): ContactsTab {
  const value = params.get('tab')
  return value === 'groups' || value === 'requests' ? value : 'friends'
}

function addFrom(params: URLSearchParams): ContactsAdd | null {
  const value = params.get('add')
  return value === 'friend' || value === 'create-group' || value === 'join-group' ? value : null
}

function contactsUrl(params: URLSearchParams): string {
  const query = params.toString()
  return query ? `${UI_ROUTES.contacts}?${query}` : UI_ROUTES.contacts
}

/** 申请列表用完整日期，不用会话列表的相对时间（与 FriendList 一致） */
function formatRequestTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const GROUP_ROLE_LABEL = { owner: 'shell.contacts.roleOwner', admin: 'shell.contacts.roleAdmin', member: 'shell.contacts.roleMember' } as const

/**
 * 预览版联系人页（Apple 分组列表）：大标题 + 好友 / 群聊 / 申请 分段控件，下面是当前分段的 inset 列表。
 * `?tab=` 决定分段（默认好友不带参数），`?add=` 决定挂载哪个 Sheet，关闭即用 replace 去掉该参数。
 */
export default function ContactsPage() {
  const { t } = useI18n()
  const text = useText()
  const router = useRouter()
  const params = useSearchParams()
  const tab = tabFrom(params)
  const add = addFrom(params)
  const pendingCount = useFriendsStore((s) => s.pendingRequests.length)

  // 只改写 tab / add，不动其它参数；replace 让返回键跳过中间态
  const replaceParams = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(params)
      mutate(next)
      void router.replace(contactsUrl(next))
    },
    [params, router],
  )
  const setTab = useCallback(
    (value: ContactsTab) => {
      replaceParams((next) => {
        next.delete('add')
        if (value === 'friends') next.delete('tab')
        else next.set('tab', value)
      })
    },
    [replaceParams],
  )
  const openAdd = useCallback(
    (value: ContactsAdd) => {
      replaceParams((next) => {
        next.set('add', value)
      })
    },
    [replaceParams],
  )
  const closeAdd = useCallback(() => {
    replaceParams((next) => {
      next.delete('add')
    })
  }, [replaceParams])

  return (
    <div className="hig-contacts">
      <div className="hig-contacts-inner">
        <header className="hig-contacts-header">
          <Toolbar className="hig-contacts-titlebar">
            <Text as="h1" variant="title1">
              {t('shell.nav.contacts')}
            </Text>
            <ToolbarFlex />
            {tab === 'friends' ? (
              <IconButton label={t('shell.list.addFriend')} variant="plain" onClick={() => openAdd('friend')} data-testid="contacts-add-friend">
                <Glyph icon={UserPlus} />
              </IconButton>
            ) : null}
            {tab === 'groups' ? (
              <>
                <IconButton label={text.joinGroup} variant="plain" onClick={() => openAdd('join-group')} data-testid="contacts-join-group">
                  <Glyph icon={LogIn} />
                </IconButton>
                <IconButton label={t('shell.list.createGroup')} variant="plain" onClick={() => openAdd('create-group')} data-testid="contacts-create-group">
                  <Glyph icon={Users} />
                </IconButton>
              </>
            ) : null}
          </Toolbar>
          <SegmentedControl<ContactsTab>
            className="hig-contacts-segments"
            label={text.segmentsLabel}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'friends', label: text.segments.friends },
              { value: 'groups', label: text.segments.groups },
              {
                value: 'requests',
                label: (
                  <>
                    {text.segments.requests}
                    {pendingCount > 0 ? (
                      <span className="hig-badge" data-variant="tint">
                        {pendingCount}
                      </span>
                    ) : null}
                  </>
                ),
              },
            ]}
          />
        </header>
        <section className="hig-contacts-tab" data-testid={`contacts-${tab}`}>
          {tab === 'friends' ? <FriendsTab onAddFriend={() => openAdd('friend')} /> : null}
          {tab === 'groups' ? <GroupsTab /> : null}
          {tab === 'requests' ? <RequestsTab /> : null}
        </section>
      </div>
      {add === 'friend' ? <AddFriendDialog onClose={closeAdd} /> : null}
      {add === 'create-group' ? <CreateGroupDialog onClose={closeAdd} /> : null}
      {add === 'join-group' ? <JoinGroupDialog onClose={closeAdd} /> : null}
    </div>
  )
}

/** 搜索框 + 错误提示 + 列表区域的公共布局；query 由各分段自己持有，切换分段不串 */
function TabBody({ children, error, onRetry, search, list }: { children?: ReactNode; error: string | null; onRetry: () => void; search?: ReactNode; list: ReactNode }) {
  const { t } = useI18n()
  return (
    <>
      {search ? (
        <div className="hig-contacts-tabbar">
          <Toolbar>{search}</Toolbar>
        </div>
      ) : null}
      {error ? (
        <div className="hig-contacts-notice" role="alert">
          <Section>
            <Row
              title={t('shell.list.loadFailed')}
              subtitle={error}
              chevron={false}
              accessory={
                <Button size="small" variant="gray" onClick={onRetry}>
                  {t('shell.list.retry')}
                </Button>
              }
            />
          </Section>
        </div>
      ) : null}
      {list}
      {children}
    </>
  )
}

function useFilter<T>(items: T[], text: (item: T) => string): { query: string; setQuery: (value: string) => void; filtered: T[] } {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? items.filter((item) => text(item).toLowerCase().includes(q)) : items
  }, [items, query, text])
  return { query, setQuery, filtered }
}

// ---------- 好友 ----------

function FriendsTab({ onAddFriend }: { onAddFriend: () => void }) {
  const { t } = useI18n()
  const friends = useFriendsStore((s) => s.friends)
  const isLoading = useFriendsStore((s) => s.isLoading)
  const hasLoaded = useFriendsStore((s) => s.hasLoaded)
  const error = useFriendsStore((s) => s.error)
  const router = useRouter()
  const { query, setQuery, filtered } = useFilter(
    friends,
    useCallback((f: Friend) => `${friendDisplayName(f)} ${f.friend_id}`, []),
  )
  // 删除确认框持有正在处理的好友；关掉后清空
  const [removing, setRemoving] = useState<Friend | null>(null)

  const openChat = (friend: Friend) => void router.push(uiChatPath(friendConversationId(friend.friend_id)))
  const openDetail = (friend: Friend) => void router.push(contactFriendPath(friend.friend_id))
  const toast = useUiToast()
  // 已拉黑的好友直接在列表里给「取消拉黑」（旧版只打个标签，得去资料页才能操作）
  const unblock = async (friend: Friend) => {
    try {
      await useFriendsStore.getState().removeBlacklist(friend.friend_id)
      toast.success(t('shell.contacts.unblock'))
    } catch (err) {
      toast.error(t('shell.contacts.blockFailed'), errorMessage(err, t('shell.contacts.removeFailed')))
    }
  }

  return (
    <TabBody
      error={hasLoaded && !isLoading ? error : null}
      onRetry={() => void useFriendsStore.getState().loadFriends()}
      search={<SearchField placeholder={t('shell.contacts.search')} value={query} onChange={setQuery} aria-label={t('shell.contacts.search')} data-testid="contacts-search" />}
      list={
        isLoading && !hasLoaded ? (
          <UiPaneLoading label={t('shell.list.loading')} />
        ) : filtered.length === 0 ? (
          <UiEmptyPane
            title={query ? t('shell.contacts.noMatch') : t('shell.contacts.noFriends')}
            action={
              query ? null : (
                <Button variant="gray" onClick={onAddFriend} data-testid="contacts-empty-add-friend">
                  <Glyph icon={UserPlus} size={17} />
                  {t('shell.list.addFriend')}
                </Button>
              )
            }
          />
        ) : (
          <div className="hig-pane-body hig-contacts-list">
            <SectionHeader>{t('shell.contacts.friends')}</SectionHeader>
            <Section>
              {filtered.map((friend) => (
                <FriendRow key={friend.friend_id} friend={friend} onMessage={() => openChat(friend)} onRemove={() => setRemoving(friend)} onUnblock={() => void unblock(friend)} onOpen={() => openDetail(friend)} />
              ))}
            </Section>
          </div>
        )
      }
    >
      <RemoveFriendAlert friend={removing} onClose={() => setRemoving(null)} />
    </TabBody>
  )
}

/**
 * 好友行。整行点进资料页（`Row` 因此是 button），「发消息」按钮不能嵌在 button 里，
 * 所以放到兄弟节点 `.hig-contacts-row-action` 里绝对定位到右侧，行本体留出右边距。
 */
const FriendRow = memo(function FriendRow({ friend, onMessage, onRemove, onUnblock, onOpen }: { friend: Friend; onMessage: () => void; onRemove: () => void; onUnblock: () => void; onOpen: () => void }) {
  const { t } = useI18n()
  const text = useText()
  const rowMenu = useRowMenuTrigger()
  const name = friendDisplayName(friend)
  const items: MenuItem[] = [
    { id: 'message', label: t('shell.contacts.message'), icon: <Glyph icon={MessageCircle} size={17} /> },
    ...(friend.is_blacklisted ? [{ id: 'unblock', label: t('shell.contacts.unblock'), icon: <Glyph icon={Ban} size={17} /> }] : []),
    { id: 'remove', label: t('shell.contacts.removeFriend'), icon: <Glyph icon={UserMinus} size={17} />, destructive: true },
  ]
  return (
    <Menu items={items} onSelect={(id) => (id === 'message' ? onMessage() : id === 'unblock' ? onUnblock() : onRemove())} anchorStyle={ROW_ANCHOR}>
      {({ open, toggle, triggerProps }) => (
        <div className="hig-contacts-row">
          <Row
            data-testid={`friend-${friend.friend_id}`}
            title={name}
            subtitle={`@${friend.friend_id}`}
            chevron={false}
            data-menu-open={open ? 'true' : undefined}
            {...triggerProps}
            {...rowMenu(toggle, onOpen)}
            leading={<UserAvatar name={name} src={friend.friend_avatar_url} size={36} />}
            accessory={friend.is_blacklisted ? <Text variant="footnote" tone="secondary" className="hig-contacts-blocked">{text.blocked}</Text> : null}
          />
          <div className="hig-contacts-row-action" aria-hidden="true">
            <Button size="small" variant="gray" onClick={onMessage} data-testid={`friend-message-${friend.friend_id}`} tabIndex={-1}>
              {t('shell.contacts.message')}
            </Button>
            <Glyph icon={ChevronRight} size={17} className="hig-row-chevron" />
          </div>
        </div>
      )}
    </Menu>
  )
})

/**
 * 删除好友确认（HIG 警告框：红色破坏性按钮 + 加粗的取消）。
 * 请求进行中忽略 Alert 自带的「点完就关」：成功才关，失败留在原地并 toast。
 */
function RemoveFriendAlert({ friend, onClose }: { friend: Friend | null; onClose: () => void }) {
  const { t } = useI18n()
  const toast = useUiToast()
  const removeFriend = useFriendsStore((s) => s.removeFriend)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const name = friend ? friendDisplayName(friend) : ''

  const close = useCallback(() => {
    if (!busyRef.current) onClose()
  }, [onClose])

  const confirm = async () => {
    if (!friend) return
    busyRef.current = true
    setBusy(true)
    try {
      await removeFriend(friend.friend_id)
      toast.success(t('chat.friendList.deleted'), t('chat.friendList.friendRemoved', { name }))
      onClose()
    } catch (err) {
      toast.error(t('chat.friendList.deleteFailed'), err instanceof Error && err.message ? err.message : t('chat.friendList.operationFailed'))
      useFriendsStore.getState().clearError()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <Alert
      open={friend !== null}
      onClose={close}
      title={t('shell.contacts.removeFriend')}
      message={friend ? t('chat.friendList.deleteConfirm', { name }) : null}
      actions={[
        { label: t('chat.friendList.cancel'), style: 'cancel' },
        {
          label: (
            <>
              {busy ? <UiSpinner size={14} /> : null}
              {t('shell.contacts.removeFriend')}
            </>
          ),
          style: 'destructive',
          onClick: () => void confirm(),
        },
      ]}
    />
  )
}

// ---------- 群 ----------

function GroupsTab() {
  const { t } = useI18n()
  const groups = useGroupStore((s) => s.myGroups)
  const isLoading = useGroupStore((s) => s.isLoading)
  const hasLoaded = useGroupStore((s) => s.hasLoaded)
  const error = useGroupStore((s) => s.error)
  const router = useRouter()
  const { query, setQuery, filtered } = useFilter(groups, useCallback((g: MyGroup) => `${g.group_name} ${g.group_id}`, []))

  return (
    <TabBody
      error={hasLoaded && !isLoading ? error : null}
      onRetry={() => void useGroupStore.getState().loadMyGroups()}
      search={<SearchField placeholder={t('chat.groupList.searchGroup')} value={query} onChange={setQuery} aria-label={t('chat.groupList.searchGroup')} data-testid="contacts-search" />}
      list={
        isLoading && !hasLoaded ? (
          <UiPaneLoading label={t('shell.list.loading')} />
        ) : filtered.length === 0 ? (
          <UiEmptyPane title={query ? t('chat.groupList.tryOtherSearch') : t('shell.contacts.noGroups')} />
        ) : (
          <div className="hig-pane-body hig-contacts-list">
            <SectionHeader>{t('shell.contacts.groups')}</SectionHeader>
            <Section>
              {filtered.map((group) => (
                <GroupRow key={group.group_id} group={group} onMessage={() => void router.push(uiChatPath(groupConversationId(group.group_id)))} onOpen={() => void router.push(contactGroupPath(group.group_id))} />
              ))}
            </Section>
          </div>
        )
      }
    />
  )
}

const GroupRow = memo(function GroupRow({ group, onMessage, onOpen }: { group: MyGroup; onMessage: () => void; onOpen: () => void }) {
  const { t } = useI18n()
  const text = useText()
  const rowMenu = useRowMenuTrigger()
  // /api/groups/my 常常没有 member_count，缺了就显示角色（与现网一致）
  const subtitle = group.member_count ? t('shell.contacts.memberCount', { n: group.member_count }) : t(GROUP_ROLE_LABEL[group.role])
  const items: MenuItem[] = [
    { id: 'message', label: t('shell.contacts.message'), icon: <Glyph icon={MessageCircle} size={17} /> },
    { id: 'manage', label: text.group.manage, icon: <Glyph icon={Users} size={17} /> },
  ]
  return (
    <Menu items={items} onSelect={(id) => (id === 'message' ? onMessage() : onOpen())} anchorStyle={ROW_ANCHOR}>
      {({ open, toggle, triggerProps }) => (
        <div className="hig-contacts-row">
          <Row
            data-testid={`group-${group.group_id}`}
            title={group.group_name}
            subtitle={subtitle}
            chevron={false}
            data-menu-open={open ? 'true' : undefined}
            {...triggerProps}
            {...rowMenu(toggle, onOpen)}
            leading={<UserAvatar name={group.group_name} src={group.group_avatar_url} size={36} />}
          />
          <div className="hig-contacts-row-action" aria-hidden="true">
            <Button size="small" variant="gray" onClick={onMessage} data-testid={`group-message-${group.group_id}`} tabIndex={-1}>
              {t('shell.contacts.message')}
            </Button>
            <Glyph icon={ChevronRight} size={17} className="hig-row-chevron" />
          </div>
        </div>
      )}
    </Menu>
  )
})

// ---------- 申请 ----------

function RequestsTab() {
  const { t } = useI18n()
  const toast = useUiToast()
  const pending = useFriendsStore((s) => s.pendingRequests)
  const sent = useFriendsStore((s) => s.sentRequests)
  const isLoading = useFriendsStore((s) => s.isLoading)
  const hasLoaded = useFriendsStore((s) => s.hasLoaded)
  const error = useFriendsStore((s) => s.error)
  // 群邀请 / 我发出的加群申请：群 store 没有对应状态，直接走 groupsApi（同 JoinGroupDialog）。
  // null = 还没拿到第一次结果，此时整页显示骨架屏，不能先闪一下「暂无申请」。
  const [invitations, setInvitations] = useState<GroupInvitation[] | null>(null)
  const [invitesError, setInvitesError] = useState<string | null>(null)
  const [invitesLoading, setInvitesLoading] = useState(false)
  const [processingInvite, setProcessingInvite] = useState<string | null>(null)
  // 同意了邀请但群开着入群审核：人还在待审队列里，行保留但按钮换成说明文字
  const [pendingApproval, setPendingApproval] = useState<ReadonlySet<string>>(() => new Set())
  const [sentGroup, setSentGroup] = useState<SentJoinRequest[] | null>(null)
  const [sentGroupError, setSentGroupError] = useState<string | null>(null)
  const [sentGroupLoading, setSentGroupLoading] = useState(false)

  const loadInvitations = useCallback(async () => {
    setInvitesLoading(true)
    try {
      setInvitations(await groupsApi.getInvitations())
      setInvitesError(null)
    } catch (err) {
      setInvitations([])
      setInvitesError(errorMessage(err, t('chat.groupList.loadInvitesFailed')))
    } finally {
      setInvitesLoading(false)
    }
  }, [t])

  const loadSentGroup = useCallback(async () => {
    setSentGroupLoading(true)
    try {
      setSentGroup(await groupsApi.getSentJoinRequests())
      setSentGroupError(null)
    } catch (err) {
      setSentGroup([])
      setSentGroupError(errorMessage(err, t('chat.groupList.loadSentRequestsFailed')))
    } finally {
      setSentGroupLoading(false)
    }
  }, [t])

  useEffect(() => {
    void loadInvitations()
    void loadSentGroup()
  }, [loadInvitations, loadSentGroup])

  const retry = () => {
    void useFriendsStore.getState().loadPendingRequests()
    void useFriendsStore.getState().loadSentRequests()
    void loadInvitations()
    void loadSentGroup()
  }

  const visibleError = hasLoaded && !isLoading ? error : null
  const loading = !visibleError && ((isLoading && !hasLoaded) || invitations === null || sentGroup === null)

  const acceptInvite = async (invitation: GroupInvitation) => {
    const requestId = invitation.request_id
    setProcessingInvite(requestId)
    try {
      await groupsApi.acceptInvitation(requestId)
    } catch (err) {
      // 403 是群主关了好友推荐加群（同一道门，文案见 messages 注释），其它才叫「失败」
      const closed = err instanceof ApiError && err.status === 403
      toast.error(t('chat.groupList.failed'), closed ? t('chat.groupList.inviteAcceptClosed') : errorMessage(err, t('chat.groupList.acceptInviteFailed')))
      setProcessingInvite(null)
      return
    }
    // 是否真的入群以群列表为准（开审核的群 accept 之后还在待审队列）
    let joined = false
    try {
      await useGroupStore.getState().loadMyGroups()
      joined = useGroupStore.getState().myGroups.some((g) => g.group_id === invitation.group_id)
    } catch {
      toast.success(t('chat.groupList.success'), t('chat.groupList.inviteAcceptedUnconfirmed'))
      setProcessingInvite(null)
      return
    }
    if (joined) {
      toast.success(t('chat.groupList.success'), t('chat.groupList.joinedViaInvite'))
      setInvitations((prev) => prev?.filter((i) => i.request_id !== requestId) ?? prev)
    } else {
      toast.success(t('chat.groupList.success'), t('chat.groupList.inviteAcceptedPendingApproval'))
      setPendingApproval((prev) => new Set(prev).add(requestId))
    }
    setProcessingInvite(null)
  }

  const declineInvite = async (invitation: GroupInvitation) => {
    const requestId = invitation.request_id
    setProcessingInvite(requestId)
    try {
      await groupsApi.declineInvitation(requestId)
      toast.success(t('chat.groupList.rejected'), t('chat.groupList.inviteRejected'))
      setInvitations((prev) => prev?.filter((i) => i.request_id !== requestId) ?? prev)
    } catch (err) {
      toast.error(t('chat.groupList.failed'), errorMessage(err, t('chat.groupList.declineInviteFailed')))
    } finally {
      setProcessingInvite(null)
    }
  }

  return (
    <TabBody
      error={visibleError}
      onRetry={retry}
      list={
        loading ? (
          <RequestsSkeleton />
        ) : (
          <div className="hig-pane-body hig-contacts-list">
            <section aria-label={t('shell.contacts.incomingRequests')}>
              <SectionHeader>{t('shell.contacts.incomingRequests')}</SectionHeader>
              {pending.length === 0 ? (
                <div className="hig-contacts-section-empty">
                  <Text variant="subheadline" tone="secondary">
                    {t('chat.friendList.noNewRequests')}
                  </Text>
                </div>
              ) : (
                <Section>
                  {pending.map((request) => (
                    <PendingRequestRow key={request.request_id} request={request} />
                  ))}
                </Section>
              )}
            </section>
            <section aria-label={t('chat.groupList.groupInvites')} data-testid="group-invites">
              <div className="hig-contacts-section-head">
                <SectionHeader>{t('chat.groupList.groupInvites')}</SectionHeader>
                <IconButton variant="gray" label={t('chat.groupList.refresh')} disabled={invitesLoading} onClick={() => void loadInvitations()} data-testid="invites-refresh">
                  <Glyph icon={RefreshCw} size={17} className={invitesLoading ? 'hig-spin' : undefined} />
                </IconButton>
              </div>
              {invitesError ? <SectionErrorRow message={invitesError} title={t('chat.groupList.loadInvitesFailed')} onRetry={() => void loadInvitations()} /> : null}
              {invitations?.length === 0 && !invitesError ? <SectionEmpty text={t('chat.groupList.noInvites')} /> : null}
              {invitations?.length ? (
                <Section>
                  {invitations.map((invitation) => (
                    <InvitationRow
                      key={invitation.request_id}
                      invitation={invitation}
                      processing={processingInvite === invitation.request_id}
                      pendingApproval={pendingApproval.has(invitation.request_id)}
                      onAccept={() => void acceptInvite(invitation)}
                      onDecline={() => void declineInvite(invitation)}
                    />
                  ))}
                </Section>
              ) : null}
            </section>
            <section aria-label={t('shell.contacts.sentRequests')} data-testid="sent-requests">
              <SectionHeader>{t('shell.contacts.sentRequests')}</SectionHeader>
              {sent.length === 0 ? (
                <SectionEmpty text={t('chat.friendList.noSentRequests')} />
              ) : (
                <Section>
                  {sent.map((request) => (
                    <SentRequestRow key={request.request_id} request={request} />
                  ))}
                </Section>
              )}
            </section>
            <section aria-label={t('chat.groupList.sentRequests')} data-testid="sent-group-requests">
              <div className="hig-contacts-section-head">
                <SectionHeader>{t('chat.groupList.sentRequests')}</SectionHeader>
                <IconButton variant="gray" label={t('chat.groupList.refresh')} disabled={sentGroupLoading} onClick={() => void loadSentGroup()} data-testid="sent-group-requests-refresh">
                  <Glyph icon={RefreshCw} size={17} className={sentGroupLoading ? 'hig-spin' : undefined} />
                </IconButton>
              </div>
              {sentGroupError ? <SectionErrorRow message={sentGroupError} title={t('chat.groupList.loadSentRequestsFailed')} onRetry={() => void loadSentGroup()} /> : null}
              {sentGroup?.length === 0 && !sentGroupError ? <SectionEmpty text={t('chat.groupList.noSentRequests')} /> : null}
              {sentGroup?.length ? (
                <Section>
                  {sentGroup.map((request) => (
                    <SentGroupRequestRow key={request.request_id} request={request} />
                  ))}
                  <SectionFooter className="hig-contacts-hint">
                    <Text variant="footnote" tone="secondary">
                      {t('chat.groupList.sentNoWithdrawHint')}
                    </Text>
                  </SectionFooter>
                </Section>
              ) : null}
            </section>
          </div>
        )
      }
    />
  )
}

/** 首次拉取前的骨架屏（复用 UiShell 启动骨架的 `.hig-boot-*` 样式）。 */
function RequestsSkeleton() {
  const { t } = useI18n()
  return (
    <div className="hig-pane-body" role="status" aria-busy="true" aria-label={t('shell.list.loading')} data-testid="requests-loading">
      <div className="hig-contacts-skeleton hig-contacts-list">
        {['a', 'b', 'c', 'd', 'e', 'f'].map((key, index) => (
          <div key={key} className="hig-boot-row">
            <span className="hig-boot-avatar" />
            <span className="hig-boot-lines">
              <span className="hig-boot-line" style={{ width: `${54 + ((index * 29) % 30)}%` }} />
              <span className="hig-boot-line hig-boot-line--short" />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function SectionEmpty({ text }: { text: string }) {
  return (
    <div className="hig-contacts-section-empty">
      <Text variant="subheadline" tone="secondary">
        {text}
      </Text>
    </div>
  )
}

function SectionErrorRow({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <Section>
      <Row title={title} subtitle={message} chevron={false} accessory={<Button size="small" variant="gray" onClick={onRetry}>{t('chat.groupList.retry')}</Button>} />
    </Section>
  )
}

/** 群邀请行：复用好友申请行的版式，右侧换成「接受 / 拒绝」。 */
function InvitationRow({ invitation, processing, pendingApproval, onAccept, onDecline }: { invitation: GroupInvitation; processing: boolean; pendingApproval: boolean; onAccept: () => void; onDecline: () => void }) {
  const { t } = useI18n()
  return (
    <RequestRow
      testId={`invitation-${invitation.request_id}`}
      avatar={<UserAvatar name={invitation.group_name} src={invitation.group_avatar_url} size={36} />}
      name={invitation.group_name}
      subtitle={t('chat.groupList.invitedBy', { name: invitation.inviter_nickname ?? invitation.inviter_id })}
      message={invitation.message}
      time={invitation.created_at}
    >
      {pendingApproval ? (
        <Text variant="footnote" tone="secondary" className="hig-contacts-blocked">
          {t('chat.groupList.inviteAcceptedPendingApproval')}
        </Text>
      ) : (
        <span className="hig-requests-actions">
          <Button size="small" variant="prominent" disabled={processing} onClick={onAccept} data-testid={`accept-invite-${invitation.request_id}`}>
            <Glyph icon={Check} size={17} />
            {t('chat.groupList.acceptInvite')}
          </Button>
          <Button size="small" variant="gray" disabled={processing} onClick={onDecline} data-testid={`decline-invite-${invitation.request_id}`}>
            <Glyph icon={X} size={17} />
            {t('chat.groupList.declineInvite')}
          </Button>
        </span>
      )}
    </RequestRow>
  )
}

/** 我发出的加群申请（只有 pending 一种状态，右侧徽标说明）。 */
function SentGroupRequestRow({ request }: { request: SentJoinRequest }) {
  const { t } = useI18n()
  return (
    <RequestRow testId={`sent-group-request-${request.group_id}`} avatar={<UserAvatar name={request.group_name} src={request.group_avatar_url} size={36} />} name={request.group_name} subtitle={`@${request.group_id}`} message={request.message} time={request.created_at}>
      <span className="hig-badge" data-variant="neutral" data-testid={`sent-group-status-${request.group_id}`}>
        {t('chat.groupList.sentStatusPending')}
      </span>
    </RequestRow>
  )
}

function RequestRow({ avatar, name, subtitle, message, time, children, testId }: { avatar: ReactNode; name: string; subtitle: string; message: string | null; time: string; children: ReactNode; testId: string }) {
  const formatted = time ? formatRequestTime(time) : ''
  return (
    <Row
      data-testid={testId}
      className="hig-contacts-request"
      leading={avatar}
      title={
        <span className="hig-contacts-request-head">
          <span className="hig-truncate">{name}</span>
          {formatted ? (
            <Text variant="footnote" tone="secondary" className="hig-contacts-request-time">
              {formatted}
            </Text>
          ) : null}
        </span>
      }
      subtitle={
        <span className="hig-contacts-request-sub">
          <span>{subtitle}</span>
          {message ? <span>{message}</span> : null}
        </span>
      }
      accessory={children}
    />
  )
}

function PendingRequestRow({ request }: { request: PendingRequest }) {
  const { t } = useI18n()
  const toast = useUiToast()
  const [busy, setBusy] = useState(false)
  const name = request.requester_nickname ?? request.request_user_id

  const act = async (action: 'approveFriendRequest' | 'rejectFriendRequest') => {
    setBusy(true)
    try {
      await useFriendsStore.getState()[action](request.request_user_id)
      if (action === 'approveFriendRequest') toast.success(t('chat.friendList.success'), t('chat.friendList.friendAdded'))
      else toast.success(t('chat.friendList.rejected'), t('chat.friendList.requestRejected'))
    } catch (err) {
      toast.error(t('chat.friendList.failed'), err instanceof Error && err.message ? err.message : t('chat.friendList.operationFailed'))
      useFriendsStore.getState().clearError()
    } finally {
      setBusy(false)
    }
  }

  return (
    <RequestRow
      testId={`pending-request-${request.request_user_id}`}
      avatar={<UserAvatar name={name} src={request.requester_avatar_url} size={36} />}
      name={name}
      subtitle={`@${request.request_user_id}`}
      message={request.request_message}
      time={request.request_time}
    >
      <span className="hig-requests-actions">
        <Button size="small" variant="prominent" disabled={busy} onClick={() => void act('approveFriendRequest')} data-testid={`approve-${request.request_user_id}`}>
          {t('chat.friendList.approve')}
        </Button>
        <Button size="small" variant="gray" disabled={busy} onClick={() => void act('rejectFriendRequest')} data-testid={`reject-${request.request_user_id}`}>
          {t('chat.friendList.reject')}
        </Button>
      </span>
    </RequestRow>
  )
}

/** 我发出的申请：后端 by design 没有撤回接口（friends.ts 注释），只读展示 */
function SentRequestRow({ request }: { request: SentRequest }) {
  const { t } = useI18n()
  const name = request.sent_to_nickname ?? request.sent_to_user_id
  return (
    <RequestRow
      testId={`sent-request-${request.sent_to_user_id}`}
      avatar={<UserAvatar name={name} src={request.sent_to_avatar_url} size={36} />}
      name={name}
      subtitle={`@${request.sent_to_user_id}`}
      message={request.sent_message}
      time={request.sent_time}
    >
      <span className="hig-badge" data-variant="neutral" data-testid={`sent-status-${request.sent_to_user_id}`}>
        {t('chat.friendList.statusPending')}
      </span>
    </RequestRow>
  )
}
