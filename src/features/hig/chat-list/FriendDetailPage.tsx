import { Ban, ChevronLeft, MessageCircle, UserMinus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useShellFold } from '@/components/shell/useShellFold'
import { friendConversationId } from '@/features/chat/lib/conversationId'
import { friendDisplayName } from '@/features/chat/lib/friendName'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { profileApi, type PublicProfileResponse } from '@/features/profile/api/profile'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { Button, Glyph, IconButton, Row, Section, Text, TextField, useConfirm } from '../design'
import { UiPaneLoading, UserAvatar, uiChatPath, useUiToast } from '../framework'
import { SettingsColumn, SettingsHeader } from '../settings/SettingsFrame'
import { DialogFrame, errorMessage, Field } from './contactsDialogs'
import { useText } from './text'
import './chatList.css'

/** 备注最长 30 字（backend-docs/friends/好友添加删除.md:133，后端 MAX_REMARK_LEN）。 */
export const REMARK_MAX_LENGTH = 30

/**
 * 好友资料页（旧 ProfileView 的 HIG 版）：头像 / 显示名 / @id / 签名，
 * 备注（仅好友可改）、昵称、地区、成为好友的时间；拉黑 / 取消拉黑、删除好友（都要确认）、发消息。
 * 数据来源不变：好友关系走 friendsStore，公开资料走 profileApi.getPublicProfile。
 */
export function FriendDetailPage({ userId }: { userId: string }) {
  const { t } = useI18n()
  const text = useText()
  const toast = useUiToast()
  const router = useRouter()
  const fold = useShellFold()
  const { confirm, dialog } = useConfirm()

  const friend = useFriendsStore((s) => s.friends.find((f) => f.friend_id === userId))
  const [profile, setProfile] = useState<PublicProfileResponse | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [remarkOpen, setRemarkOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setProfile(null)
    setProfileError(null)
    setProfileLoading(true)
    profileApi
      .getPublicProfile(userId)
      .then((p) => {
        if (!alive) return
        setProfile(p)
        setProfileLoading(false)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setProfileError(errorMessage(err, ''))
        setProfileLoading(false)
      })
    return () => {
      alive = false
    }
  }, [userId])

  const name = friend ? friendDisplayName(friend) : (profile?.user_nickname ?? userId)
  const avatar = profile?.user_avatar_url ?? friend?.friend_avatar_url ?? null
  const remark = friend?.friend_remark?.trim() || ''

  const openChat = () => router.push(uiChatPath(friendConversationId(userId)))

  /** 拉黑 / 取消拉黑；拉黑前确认（好友关系保留，双方收不到消息）。 */
  const toggleBlock = async () => {
    if (!friend) return
    if (!friend.is_blacklisted) {
      const ok = await confirm({
        title: t('shell.contacts.block'),
        message: t('shell.contacts.confirmBlock'),
        confirmLabel: t('shell.contacts.block'),
        destructive: true,
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      if (friend.is_blacklisted) await useFriendsStore.getState().removeBlacklist(userId)
      else await useFriendsStore.getState().addBlacklist(userId)
      toast.success(t(friend.is_blacklisted ? 'shell.contacts.unblock' : 'shell.contacts.block'))
    } catch (err) {
      toast.error(t('shell.contacts.blockFailed'), errorMessage(err, t('shell.contacts.blockFailed')))
    } finally {
      setBusy(false)
    }
  }

  /** 删除好友：确认后调 store，成功回到联系人页。 */
  const remove = async () => {
    if (!friend) return
    const ok = await confirm({
      title: t('shell.contacts.removeFriend'),
      message: t('chat.friendList.deleteConfirm', { name }),
      destructive: true,
      confirmLabel: t('shell.contacts.removeFriend'),
    })
    if (!ok) return
    setBusy(true)
    try {
      await useFriendsStore.getState().removeFriend(userId)
      toast.success(t('chat.friendList.deleted'), t('chat.friendList.friendRemoved', { name }))
      router.replace(ROUTES.app.contacts)
    } catch (err) {
      toast.error(t('shell.contacts.removeFailed'), errorMessage(err, t('chat.friendList.operationFailed')))
      useFriendsStore.getState().clearError()
    } finally {
      setBusy(false)
    }
  }

  if (profileLoading && !friend && !profileError) {
    return (
      <div className="hig-contacts hig-detail">
        <SettingsHeader title={t('shell.contacts.friends')} />
        <UiPaneLoading label={t('shell.list.loading')} />
      </div>
    )
  }

  return (
    <div className="hig-contacts hig-detail" data-testid="friend-detail">
      <SettingsHeader
        title={t('shell.contacts.friends')}
        tools={
          fold === 'phone' ? (
            // 手机返回键回联系人列表对应分区（push，不走 history.back：深链 / 刷新时历史里没有列表）
            <IconButton label={text.back} data-testid="friend-detail-back" onClick={() => router.push(`${ROUTES.app.contacts}?tab=friends`)}>
              <Glyph icon={ChevronLeft} size={20} />
            </IconButton>
          ) : undefined
        }
      />
      <div className="hig-pane-body">
        <SettingsColumn>
          <div className="hig-detail-hero">
            <UserAvatar name={name} src={avatar} size={96} />
            <Text as="h2" variant="title1" className="hig-detail-name">
              <span data-testid="friend-detail-name">{name}</span>
            </Text>
            <Text variant="subheadline" tone="secondary">
              @{userId}
            </Text>
            {friend?.is_blacklisted ? (
              <span className="hig-badge" data-variant="neutral" data-testid="friend-detail-blocked">
                {text.blocked}
              </span>
            ) : null}
            {profile?.user_signature ? (
              <Text as="p" variant="callout" tone="secondary" className="hig-detail-bio">
                {profile.user_signature}
              </Text>
            ) : null}
          </div>

          {profileError ? (
            <div className="hig-contacts-inline-error" role="alert">
              {t('shell.contacts.loadFailed')}
              {profileError ? `: ${profileError}` : ''}
            </div>
          ) : null}

          {!friend ? (
            <Section>
              <Row title={t('shell.contacts.notFriend')} chevron={false} />
            </Section>
          ) : (
            <Section>
              <Row
                title={t('shell.contacts.remark')}
                subtitle={remark || t('shell.contacts.noRemark')}
                chevron={false}
                data-testid="friend-detail-remark"
                accessory={
                  <Button size="small" variant="gray" onClick={() => setRemarkOpen(true)} data-testid="friend-detail-edit-remark">
                    {remark ? t('shell.contacts.editRemark') : t('shell.contacts.setRemark')}
                  </Button>
                }
              />
            </Section>
          )}

          <Section data-testid="friend-detail-profile">
            {friend && remark && profile?.user_nickname ? <Row title={t('shell.contacts.nickname')} subtitle={profile.user_nickname} chevron={false} /> : null}
            {profile?.user_signature ? <Row title={t('shell.contacts.signature')} subtitle={profile.user_signature} chevron={false} /> : null}
            {profile?.region ? <Row title={t('shell.contacts.region')} subtitle={profile.region} chevron={false} /> : null}
            {friend ? (
              <Row title={t('shell.contacts.memberSince')} subtitle={new Date(friend.add_time).toLocaleDateString()} chevron={false} />
            ) : null}
          </Section>

          {friend ? (
            <div className="hig-detail-actions">
              <Button variant="prominentGlass" size="large" onClick={openChat} data-testid="friend-detail-message">
                <Glyph icon={MessageCircle} size={20} />
                {t('shell.contacts.message')}
              </Button>
              <Button variant="gray" size="large" onClick={() => void toggleBlock()} disabled={busy} data-testid="friend-detail-block">
                <Glyph icon={Ban} size={20} />
                {friend.is_blacklisted ? t('shell.contacts.unblock') : t('shell.contacts.block')}
              </Button>
              <Button variant="gray" size="large" destructive onClick={() => void remove()} disabled={busy} data-testid="friend-detail-remove">
                <Glyph icon={UserMinus} size={20} />
                {t('shell.contacts.removeFriend')}
              </Button>
            </div>
          ) : null}
        </SettingsColumn>
      </div>

      {friend && remarkOpen ? <RemarkSheet userId={userId} initial={remark} onClose={() => setRemarkOpen(false)} /> : null}
      {dialog}
    </div>
  )
}

/** 修改备注：一个输入框，Enter 提交（输入法组字中的 Enter 不算），上限 30 字。挂载即打开（同 contactsDialogs 的做法）。 */
function RemarkSheet({ userId, initial, onClose }: { userId: string; initial: string; onClose: () => void }) {
  const { t } = useI18n()
  const toast = useUiToast()
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formId = 'friend-remark-form'

  const save = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await useFriendsStore.getState().setRemark(userId, value)
      toast.success(t('shell.contacts.remark'), value.trim() || t('shell.contacts.noRemark'))
      onClose()
    } catch (err) {
      setError(errorMessage(err, t('chat.friendList.operationFailed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogFrame
      title={t('shell.contacts.remark')}
      onClose={onClose}
      formId={formId}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
      busy={busy}
      busyLabel={t('shell.contacts.save')}
      submitLabel={t('shell.contacts.save')}
      submitTestId="friend-remark-submit"
    >
      <Field id="friend-remark" label={t('shell.contacts.remark')} error={error}>
        <TextField
          id="friend-remark"
          value={value}
          maxLength={REMARK_MAX_LENGTH}
          placeholder={t('shell.contacts.remarkPlaceholder')}
          aria-label={t('shell.contacts.remark')}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            // 输入法组字中的 Enter 是「上屏」，不是提交
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            void save()
          }}
          data-testid="friend-remark-input"
        />
      </Field>
    </DialogFrame>
  )
}
