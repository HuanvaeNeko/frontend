import { Check, LogIn, MessageCircle, Pin, PinOff, Plus, Search, UserPlus, Users } from 'lucide-react'
import { memo, useCallback, useState, type ReactNode } from 'react'
import { useShellFold } from '@/components/shell/useShellFold'
import { useUnifiedConversations, type UnifiedConversation } from '@/features/chat/hooks/useUnifiedConversations'
import { markConversationRead } from '@/features/chat/hooks/useRealtimeMessages'
import { parseConversationId } from '@/features/chat/lib/conversationId'
import { formatMessageTime } from '@/features/chat/lib/formatMessageTime'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { usePinnedStore } from '@/features/chat/store/pinnedStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { Badge, Button, Glyph, IconButton, Menu, SearchField, SectionHeader, Text, Toolbar, ToolbarFlex, type MenuItem } from '../design'
import { UI_ROUTES, UiActionButton, UiEmptyPane, UserAvatar, uiChatPath } from '../framework'
import type { ContactsAdd } from './contactsDialogs'
import { useRowMenuTrigger } from './rowMenu'
import { useText } from './text'
import './chatList.css'

/** 加载骨架的占位行。key 用固定字符串，不跟下标走。 */
const SKELETON_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const

/** 整行当菜单触发器：Menu 的锚点 span 得撑满容器 */
const ROW_ANCHOR = { display: 'flex', width: '100%', minWidth: 0 } as const

interface TimeLabels {
  yesterday: string
  weekdays: readonly string[]
}

interface ConversationRowProps {
  conversation: UnifiedConversation
  selected: boolean
  labels: TimeLabels
  onSelect: (id: string) => void
  onTogglePin: (id: string) => void
  onMarkRead: (id: string) => void
}

/**
 * 会话行（HIG 侧栏行）：头像（右下角未读角标）+ 名称 / 群聊标签 / 时间 + 最后一条消息预览 / 置顶标记。
 * 右键、长按、ContextMenu 键打开菜单：置顶 / 取消置顶、标记已读（无未读时禁用）。
 * 已拉黑的好友：名字删除线、整行弱化（旧 ConversationCard 的做法）。
 */
const ConversationRow = memo(function ConversationRow({ conversation: c, selected, labels, onSelect, onTogglePin, onMarkRead }: ConversationRowProps) {
  const { t } = useI18n()
  const rowMenu = useRowMenuTrigger()
  const time = c.lastMessageTime ? formatMessageTime(c.lastMessageTime, new Date(), labels) : ''
  const preview = c.preview ?? t('shell.list.noMessage')
  const items: MenuItem[] = [
    { id: 'pin', label: c.pinned ? t('shell.list.unpin') : t('shell.list.pin'), icon: <Glyph icon={c.pinned ? PinOff : Pin} size={17} /> },
    { id: 'read', label: t('shell.list.markRead'), icon: <Glyph icon={Check} size={17} />, disabled: c.unreadCount === 0 },
  ]
  return (
    <Menu items={items} onSelect={(id) => (id === 'pin' ? onTogglePin(c.id) : onMarkRead(c.id))} anchorStyle={ROW_ANCHOR}>
      {({ open, toggle, triggerProps }) => (
        <button
          type="button"
          className="hig-sidebar-row"
          data-testid={`conversation-${c.id}`}
          data-selected={selected ? 'true' : undefined}
          data-blocked={c.blacklisted ? 'true' : undefined}
          aria-current={selected ? 'true' : undefined}
          title={c.name}
          data-menu-open={open ? 'true' : undefined}
          {...triggerProps}
          {...rowMenu(toggle, () => onSelect(c.id))}
        >
          <span className="hig-chat-avatar">
            <UserAvatar name={c.name} src={c.avatarUrl} size={36} />
            {c.unreadCount > 0 ? <Badge count={c.unreadCount} className="hig-chat-unread" /> : null}
          </span>
          <span className="hig-chat-row-main">
            <span className="hig-chat-row-head">
              <Text variant="headline" tone={c.blacklisted ? 'tertiary' : 'default'} className="hig-truncate hig-chat-row-name">
                {c.name}
              </Text>
              {c.kind === 'group' ? <span className="hig-chat-tag">{t('shell.list.groupTag')}</span> : null}
              {time ? (
                <Text variant="footnote" tone="secondary" className="hig-chat-time">
                  {time}
                </Text>
              ) : null}
            </span>
            <span className="hig-chat-row-sub">
              <Text variant="subheadline" tone="secondary" className="hig-truncate">
                {preview}
              </Text>
              {c.pinned ? (
                <span className="hig-chat-pinned" role="img" aria-label={t('shell.list.pinned')}>
                  <Glyph icon={Pin} size={17} filled />
                </span>
              ) : null}
            </span>
          </span>
        </button>
      )}
    </Menu>
  )
})

function EmptyIcon({ icon }: { icon: ReactNode }) {
  return <span className="hig-chat-empty-icon">{icon}</span>
}

/**
 * 会话列表栏：桌面时是 UiShell 里的玻璃侧栏内容（搜索 + 新建 + 列表，直接放在玻璃上，不叠玻璃）；
 * 平板 / 手机时 ChatPage 把它当内容栏渲染，所以多一行大标题。数据层与 Fluent 版完全一致。
 */
export function ConversationListPane({ selectedId }: { selectedId: string | null }) {
  const { t } = useI18n()
  const text = useText()
  const router = useRouter()
  const fold = useShellFold()
  const { conversations, status } = useUnifiedConversations()
  const friendsError = useFriendsStore((s) => s.error)
  const groupsError = useGroupStore((s) => s.error)
  const togglePin = usePinnedStore((s) => s.toggle)
  const [query, setQuery] = useState('')

  const loadState = friendsError || groupsError ? 'error' : status
  const q = query.trim().toLowerCase()
  const visible = conversations.filter((c) => c.name.toLowerCase().includes(q) || (c.preview ?? '').toLowerCase().includes(q))
  const pinned = visible.filter((c) => c.pinned)
  const others = visible.filter((c) => !c.pinned)
  const showHeaders = q === ''
  const labels: TimeLabels = { yesterday: t('shell.list.yesterday'), weekdays: t('shell.list.weekdays').split(',') }

  const openContacts = useCallback(
    (add: ContactsAdd) => {
      void router.push(add === 'friend' ? `${UI_ROUTES.contacts}?add=friend` : `${UI_ROUTES.contacts}?tab=groups&add=${add}`)
    },
    [router],
  )
  const handleSelect = useCallback((id: string) => void router.push(uiChatPath(id)), [router])
  const handleTogglePin = useCallback((id: string) => togglePin(id), [togglePin])
  const handleMarkRead = useCallback((id: string) => {
    const parsed = parseConversationId(id)
    if (!parsed) return
    markConversationRead(parsed.kind, parsed.kind === 'friend' ? parsed.userId : parsed.groupId)
  }, [])
  const handleRetry = useCallback(() => {
    void useFriendsStore.getState().loadFriends()
    void useGroupStore.getState().loadMyGroups()
  }, [])

  const newItems: MenuItem[] = [
    { id: 'friend', label: t('shell.list.addFriend'), icon: <Glyph icon={UserPlus} size={17} /> },
    { id: 'create-group', label: t('shell.list.createGroup'), icon: <Glyph icon={Users} size={17} /> },
    { id: 'join-group', label: text.joinGroup, icon: <Glyph icon={LogIn} size={17} /> },
  ]
  const newMenu = (
    <Menu items={newItems} onSelect={(id) => openContacts(id as ContactsAdd)} align="end">
      {({ open, toggle, triggerProps }) => (
        <IconButton label={text.newLabel} variant="plain" data-testid="list-new" {...triggerProps} onClick={toggle}>
          <Glyph icon={Plus} filled={open} />
        </IconButton>
      )}
    </Menu>
  )
  // 平板 / 手机上列表栏就是整个页面，补一行大标题；桌面侧栏太窄，只留搜索 + 新建
  const standalone = fold !== 'desktop'

  let body: ReactNode
  if (loadState === 'loading') {
    // 列表还没回来：先按真实会话行的形状画骨架（头像 + 两行文字），不整栏转圈
    body = (
      <div className="hig-sidebar-rows" role="status" aria-busy="true" aria-label={t('shell.list.loading')} data-testid="list-loading">
        {SKELETON_ROWS.map((row, index) => (
          <div key={row} className="hig-boot-row">
            <span className="hig-boot-avatar" />
            <span className="hig-boot-lines">
              <span className="hig-boot-line" style={{ width: `${54 + ((index * 29) % 30)}%` }} />
              <span className="hig-boot-line hig-boot-line--short" />
            </span>
          </div>
        ))}
      </div>
    )
  } else if (loadState === 'error') {
    body = (
      <UiEmptyPane
        title={t('shell.list.loadFailed')}
        action={
          <Button variant="prominent" onClick={handleRetry}>
            {t('shell.list.retry')}
          </Button>
        }
      >
        {friendsError || groupsError}
      </UiEmptyPane>
    )
  } else if (conversations.length === 0) {
    body = (
      <UiEmptyPane
        title={
          <span className="hig-chat-empty">
            <EmptyIcon icon={<Glyph icon={MessageCircle} size={24} />} />
            {t('shell.list.empty')}
          </span>
        }
        action={
          <UiActionButton onClick={() => openContacts('friend')} data-testid="list-empty-add-friend">
            {t('shell.list.addFriend')}
          </UiActionButton>
        }
      >
        {text.listEmptyHint}
      </UiEmptyPane>
    )
  } else if (visible.length === 0) {
    body = (
      <UiEmptyPane
        title={
          <span className="hig-chat-empty">
            <EmptyIcon icon={<Glyph icon={Search} size={24} />} />
            {t('shell.list.noMatch')}
          </span>
        }
      />
    )
  } else {
    body = (
      <div className="hig-sidebar-rows" data-testid="conversation-list">
        {showHeaders && pinned.length > 0 ? <SectionHeader>{t('shell.list.pin')}</SectionHeader> : null}
        {pinned.map((c) => (
          <ConversationRow key={c.id} conversation={c} selected={c.id === selectedId} labels={labels} onSelect={handleSelect} onTogglePin={handleTogglePin} onMarkRead={handleMarkRead} />
        ))}
        {showHeaders ? <SectionHeader>{t('shell.nav.chat')}</SectionHeader> : null}
        {others.map((c) => (
          <ConversationRow key={c.id} conversation={c} selected={c.id === selectedId} labels={labels} onSelect={handleSelect} onTogglePin={handleTogglePin} onMarkRead={handleMarkRead} />
        ))}
      </div>
    )
  }

  return (
    <div className="hig-sidebar-list hig-chat-list">
      <div className="hig-chat-list-header">
        {standalone ? (
          <Toolbar className="hig-chat-list-titlebar">
            <Text as="h1" variant="title1">
              {t('shell.nav.chat')}
            </Text>
            <ToolbarFlex />
            {newMenu}
          </Toolbar>
        ) : null}
        <Toolbar>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t('shell.list.searchPlaceholder')}
            aria-label={t('shell.list.searchPlaceholder')}
            data-testid="list-search"
            className="hig-chat-list-search"
          />
          {standalone ? null : newMenu}
        </Toolbar>
      </div>
      {body}
    </div>
  )
}
