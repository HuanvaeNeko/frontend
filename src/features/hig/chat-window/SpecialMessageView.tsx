import { Users, Video } from 'lucide-react'
import { useEffect, useState } from 'react'
import { groupsApi, type PublicGroupInfo } from '@/features/chat/api/groups'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { Button, Glyph, Text } from '../design'
import { uiChatPath } from '../framework/routes'
import { UserAvatar } from '../framework/UserAvatar'
import { useUiToast } from '../framework/toast'
import { UiSpinner } from '../framework/panes'
import { useChatWindowText } from './text'

/**
 * 文本 / 图片 / 视频 / 文件 / 卡片之外的消息类型：会议邀请、群名片（系统提示 / 撤回提示在 MessageBubble 里）。
 * 逻辑照搬 Fluent 版 SpecialMessageView，只把 UI 换成 HIG：
 * - meeting_invite 的「加入会议」跳预览版之外的 `/app/video-meeting`（会议页没有 /ui 版本，和旧版一致）；
 * - group_card 的「进入群聊」跳预览版自己的 `uiChatPath`。
 */
function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

const ICON_TILE: React.CSSProperties = { borderRadius: 10, background: 'color-mix(in srgb, var(--tint) 14%, transparent)', color: 'var(--tint)' }
const NEUTRAL_TILE: React.CSSProperties = { borderRadius: 10, background: 'var(--fill-secondary)', color: 'var(--label-secondary)' }

/** meeting_invite：content 是 {room_id, password, room_name, creator_name, creator_avatar} */
export function MeetingInviteView({ content, isOwn }: { content: string; isOwn: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const invite = parseJsonObject(content)
  const roomId = str(invite?.room_id)
  if (!invite || !roomId) {
    return (
      <Text variant="callout" tone="secondary">
        {t('chat.window.meetingInviteFallback')}
      </Text>
    )
  }

  const password = str(invite.password)
  const query = new URLSearchParams({ room: roomId })
  if (password) query.set('pwd', password)

  return (
    <div className="flex flex-col gap-2" style={{ minWidth: 220 }}>
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center" style={ICON_TILE}>
          <Glyph icon={Video} />
        </span>
        <div className="min-w-0">
          <span className="block hig-truncate">
            <Text variant="callout" style={{ fontWeight: 600 }}>
              {t('chat.window.meetingInviteTitle', { name: str(invite.creator_name) || t('chat.window.otherSide') })}
            </Text>
          </span>
          <Text as="p" variant="caption" tone="secondary" className="block hig-truncate" style={{ margin: 0 }}>
            {[str(invite.room_name), t('chat.window.meetingRoomId', { id: roomId })].filter(Boolean).join(' · ')}
          </Text>
        </div>
      </div>
      <Button size="small" variant={isOwn ? 'gray' : 'prominent'} onClick={() => router.push(`${ROUTES.app.videoMeeting}?${query.toString()}`)}>
        {t('chat.window.joinMeeting')}
      </Button>
    </div>
  )
}

/** group_card：content 是 {group_id}；群名 / 头像 / 人数不在消息体里，按 /public 现拉 */
export function GroupCardView({ content, isOwn }: { content: string; isOwn: boolean }) {
  const { t } = useI18n()
  const toast = useUiToast()
  const router = useRouter()
  const text = useChatWindowText()
  const groupId = str(parseJsonObject(content)?.group_id)
  const isMember = useGroupStore((s) => s.myGroups.some((g) => g.group_id === groupId))
  const [info, setInfo] = useState<PublicGroupInfo | null>(null)
  const [failed, setFailed] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applied, setApplied] = useState(false)

  useEffect(() => {
    if (!groupId) return
    let alive = true
    groupsApi
      .getPublicGroupInfo(groupId)
      .then((data) => {
        if (alive) setInfo(data)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [groupId])

  if (!groupId) {
    return (
      <Text variant="callout" tone="secondary">
        {t('chat.window.groupCardFallback')}
      </Text>
    )
  }

  const apply = async () => {
    setApplying(true)
    try {
      // 群名片落地走「好友推荐」这条路（source="referral"，群主可用 allow_join_via_referral 关掉）
      const result = await groupsApi.applyToJoin(groupId, 'referral')
      setApplied(true)
      toast.success(result.status === 'joined' ? t('chat.window.groupCardJoined') : t('chat.window.groupCardApplied'))
      if (result.status === 'joined') void useGroupStore.getState().loadMyGroups().catch(() => undefined)
    } catch (error) {
      toast.error(t('chat.window.groupCardApplyFailed'), error instanceof Error ? error.message : undefined)
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="flex flex-col gap-2" style={{ minWidth: 220 }}>
      <Text variant="caption" tone="secondary">
        {t('chat.window.groupCardLabel')}
      </Text>
      <div className="flex items-center gap-2">
        {info?.group_avatar_url ? (
          <UserAvatar name={info.group_name} src={info.group_avatar_url} size={36} className="rounded-[10px]" />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center" style={NEUTRAL_TILE}>
            <Glyph icon={Users} />
          </span>
        )}
        <div className="min-w-0">
          <span className="block hig-truncate">
            <Text variant="callout" style={{ fontWeight: 600 }}>
              {info?.group_name ?? (failed ? t('chat.window.groupCardUnavailable') : '…')}
            </Text>
          </span>
          {info ? (
            <Text as="p" variant="caption" tone="secondary" className="block hig-truncate" style={{ margin: 0 }}>
              {t('shell.contacts.memberCount', { n: info.member_count })}
              {info.group_description ? ` · ${info.group_description}` : ''}
            </Text>
          ) : null}
        </div>
      </div>
      {info ? (
        isMember ? (
          <Button size="small" variant={isOwn ? 'gray' : 'prominent'} onClick={() => router.push(uiChatPath(`g-${groupId}`))}>
            {t('chat.window.groupCardEnter')}
          </Button>
        ) : !info.allow_join_via_referral ? (
          <Text variant="callout" tone="secondary">
            {t('chat.window.groupCardClosed')}
          </Text>
        ) : (
          <Button size="small" variant={isOwn ? 'gray' : 'prominent'} disabled={applying || applied} onClick={() => void apply()}>
            {applying ? <UiSpinner size={12} /> : null}
            {applied ? t('chat.window.groupCardApplied') : t('chat.window.groupCardApply')}
          </Button>
        )
      ) : null}
      {!info && !failed ? (
        <Text variant="caption" tone="tertiary">
          {text.loadingHint}
        </Text>
      ) : null}
    </div>
  )
}
