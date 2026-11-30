import { ChevronLeft, Info, Phone, Video } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useShellFold } from '@/components/shell/useShellFold'
import { groupsApi } from '@/features/chat/api/groups'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import type { Conversation } from '@/features/chat/store/chatStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { contactFriendPath, contactGroupPath, ROUTES } from '@/lib/routes'
import { Glyph, IconButton, Menu, Text, Toolbar, ToolbarGroup } from '../design'
import { UI_ROUTES } from '../framework/routes'
import { UserAvatar } from '../framework/UserAvatar'
import { interpolate, useChatWindowText } from './text'

/**
 * 聊天窗工具栏（52px，实底，不做玻璃——它坐在不透明的内容面板上）。
 * 逻辑照搬 Fluent 版 ChatWindowHeader：在线状态 / 群人数 / 跳转全部不变，
 * 只是把标题、副标题、按钮换成 Apple HIG 的工具栏样式（iMessage 的会话头部）。
 * 手机折叠多一个「返回」：直接去列表页（`/app/chat`）而不是 history.back()——从通知、刷新、外链
 * 直达会话时历史里没有列表页，back 会退出应用；回退永远落在列表上，可预期。
 */
export function ChatWindowHeader({ conversation, pending = false }: { conversation: Conversation; pending?: boolean }) {
  const { t } = useI18n()
  const text = useChatWindowText()
  const router = useRouter()
  const fold = useShellFold()
  const isGroup = conversation.type === 'group'
  const online = useFriendsStore((s) => (conversation.type === 'friend' ? s.onlineStatus.get(conversation.id) : undefined)) ?? conversation.online
  const memberCount = useGroupStore((s) => (isGroup ? s.myGroups.find((g) => g.group_id === conversation.id)?.member_count : undefined))
  const [fetchedCount, setFetchedCount] = useState<number | null>(null)

  useEffect(() => {
    if (!isGroup || memberCount !== undefined) return
    let cancelled = false
    groupsApi
      .getPublicGroupInfo(conversation.id)
      .then((info) => {
        if (!cancelled && typeof info.member_count === 'number') setFetchedCount(info.member_count)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [conversation.id, isGroup, memberCount])

  const shownCount = memberCount ?? fetchedCount
  const subtitle = isGroup
    ? shownCount
      ? interpolate(text.groupMemberCount, { n: shownCount })
      : t('chat.window.group')
    : online
      ? t('layout.online')
      : conversation.unreadCount > 0
        ? interpolate(text.unread, { n: conversation.unreadCount })
        : t('chat.window.friend')

  const profileHref = isGroup ? contactGroupPath(conversation.id) : contactFriendPath(conversation.id)
  const startCall = () => router.push(ROUTES.app.videoMeeting)

  return (
    <Toolbar className="relative z-10 shrink-0 border-b border-[var(--separator)]" data-testid="chat-header">
      {fold === 'phone' ? (
        <IconButton variant="glass" label={text.back} data-testid="chat-header-back" onClick={() => router.push(UI_ROUTES.chat)}>
          <Glyph icon={ChevronLeft} />
        </IconButton>
      ) : null}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
        <UserAvatar name={conversation.name} src={conversation.avatar} size={28} />
        <div className="min-w-0">
          {pending ? (
            // 资料还没回来：名字、副标题先占着位，宽度贴近真实标题，回来时不跳
            <>
              <span className="block" data-testid="chat-header-name">
                <span className="hig-boot-line" style={{ width: 96 }} />
              </span>
              <span className="block hig-truncate" data-testid="chat-header-subtitle">
                {/* 副标题按会话类型就能定（好友 / 群聊），不必等资料 */}
                <Text variant="footnote" tone="secondary">
                  {isGroup ? t('chat.window.group') : t('chat.window.friend')}
                </Text>
              </span>
            </>
          ) : (
            <>
              <span className="block hig-truncate" data-testid="chat-header-name">
                <Text variant="title2">{conversation.name}</Text>
              </span>
              <span className="block hig-truncate" data-testid="chat-header-subtitle">
                <Text variant="footnote" tone="secondary">
                  {subtitle}
                </Text>
              </span>
            </>
          )}
        </div>
      </div>
      <ToolbarGroup>
        <IconButton label={text.voiceCall} data-testid="chat-header-call" onClick={startCall}>
          <Glyph icon={Phone} />
        </IconButton>
        <IconButton label={text.videoCall} data-testid="chat-header-video-call" onClick={startCall}>
          <Glyph icon={Video} />
        </IconButton>
        <Menu
          align="end"
          items={[
            { id: 'profile', label: text.viewProfile },
            // 群管理页（成员 / 公告 / 入群策略）只有群才有；好友会话不出这一项
            ...(isGroup ? [{ id: 'manage', label: t('chat.window.groupManage') }] : []),
            { id: 'call', label: text.call },
          ]}
          onSelect={(id) => {
            if (id === 'profile') router.push(profileHref)
            if (id === 'manage') router.push(contactGroupPath(conversation.id))
            if (id === 'call') startCall()
          }}
        >
          {({ toggle, triggerProps }) => (
            <IconButton label={text.more} data-testid="chat-header-profile" onClick={toggle} {...triggerProps}>
              <Glyph icon={Info} />
            </IconButton>
          )}
        </Menu>
      </ToolbarGroup>
    </Toolbar>
  )
}
