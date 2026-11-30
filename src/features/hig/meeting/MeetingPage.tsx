/**
 * 会议大厅（HIG / 系统设置风格，/app/meeting）。
 * 流程与旧版 WebRTCPanel 完全一致：
 * - 创建房间：`webrtcApi.createRoom` → 跳 `/app/video-meeting?room=&token=&creator=true[&pwd=]`；
 * - 加入房间：`webrtcApi.joinRoom` → 跳 `/app/video-meeting?room=&token=[&name=]`。
 * 差异只在界面：两个 Dialog 改成 Sheet，最大人数用 SegmentedControl；旧版的「有效期」下拉从未发给后端，这里直接去掉。
 */
import { useState } from 'react'
import { Globe, ShieldCheck, Users, Video } from 'lucide-react'
import { webrtcApi } from '@/features/webrtc/api/webrtc'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { AuthField } from '../auth/AuthCard'
import { Button, Glyph, Row, Section, SectionHeader, SegmentedControl, Sheet, Text, TextField } from '../design'
import { useUiToast } from '../framework/toast'
import './meeting.css'

const MAX_PARTICIPANTS = ['2', '5', '10', '20'] as const

export default function MeetingPage() {
  const { t } = useI18n()
  const router = useRouter()
  const toast = useUiToast()

  const [showCreateSheet, setShowCreateSheet] = useState(false)
  const [showJoinSheet, setShowJoinSheet] = useState(false)

  // 创建房间
  const [roomName, setRoomName] = useState('')
  const [roomPassword, setRoomPassword] = useState('')
  const [maxParticipants, setMaxParticipants] = useState<(typeof MAX_PARTICIPANTS)[number]>('5')
  const [creating, setCreating] = useState(false)

  // 加入房间
  const [joinRoomId, setJoinRoomId] = useState('')
  const [joinPassword, setJoinPassword] = useState('')
  const [joinNickname, setJoinNickname] = useState('')
  const [joinError, setJoinError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)

  const handleCreateRoom = async () => {
    if (creating) return
    setCreating(true)
    try {
      const response = await webrtcApi.createRoom({
        name: roomName.trim() || undefined,
        password: roomPassword || undefined,
        max_participants: Number.parseInt(maxParticipants, 10),
      })
      toast.success(t('chat.webrtc.success'), t('chat.webrtc.roomCreatedRedirecting'))
      setShowCreateSheet(false)
      const params = new URLSearchParams({ room: response.room_id, token: response.ws_token, creator: 'true' })
      if (roomPassword) params.set('pwd', roomPassword)
      router.push(`${ROUTES.app.videoMeeting}?${params.toString()}`)
    } catch (error) {
      toast.error(t('chat.webrtc.createFailedTitle'), error instanceof Error ? error.message : t('chat.webrtc.createFailedDesc'))
    } finally {
      setCreating(false)
    }
  }

  const handleJoinRoom = async () => {
    const roomId = joinRoomId.trim()
    if (!roomId) {
      setJoinError(t('chat.webrtc.enterRoomId'))
      toast.error(t('chat.webrtc.error'), t('chat.webrtc.enterRoomId'))
      return
    }
    if (joining) return
    setJoinError(null)
    setJoining(true)
    const nickname = joinNickname.trim()
    try {
      const response = await webrtcApi.joinRoom(roomId, { password: joinPassword, display_name: nickname || 'Anonymous' })
      toast.success(t('chat.webrtc.success'), t('chat.webrtc.joinedRedirecting'))
      setShowJoinSheet(false)
      const params = new URLSearchParams({ room: roomId, token: response.ws_token || '' })
      if (nickname) params.set('name', nickname)
      router.push(`${ROUTES.app.videoMeeting}?${params.toString()}`)
    } catch (error) {
      toast.error(t('chat.webrtc.joinFailedTitle'), error instanceof Error ? error.message : t('chat.webrtc.joinFailedDesc'))
    } finally {
      setJoining(false)
    }
  }

  const features = [
    { icon: Users, color: 'var(--sys-blue)', text: t('chat.webrtc.feature1') },
    { icon: Globe, color: 'var(--sys-teal)', text: t('chat.webrtc.feature2') },
    { icon: Video, color: 'var(--sys-green)', text: t('chat.webrtc.feature3') },
    { icon: ShieldCheck, color: 'var(--sys-orange)', text: t('chat.webrtc.feature4') },
  ]

  return (
    <div className="hig-meeting" data-testid="meeting-page">
      <header className="hig-meeting-header">
        <Text as="h1" variant="title1" className="hig-title1">
          {t('chat.webrtc.title')}
        </Text>
      </header>
      <div className="hig-pane-body">
        <div className="hig-meeting-column">
          <Text as="p" variant="callout" tone="secondary">
            {t('chat.webrtc.subtitle')}
          </Text>

          <div className="hig-meeting-actions">
            <div className="hig-meeting-action">
              <Button variant="prominent" size="xlarge" onClick={() => setShowCreateSheet(true)} data-testid="meeting-create">
                <Glyph icon={Video} size={24} />
                {t('chat.webrtc.createRoom')}
              </Button>
              <Text as="span" variant="footnote" tone="tertiary">
                {t('chat.webrtc.createRoomDesc')}
              </Text>
            </div>
            <div className="hig-meeting-action">
              <Button variant="gray" size="xlarge" onClick={() => setShowJoinSheet(true)} data-testid="meeting-join">
                <Glyph icon={Users} size={24} />
                {t('chat.webrtc.joinRoom')}
              </Button>
              <Text as="span" variant="footnote" tone="tertiary">
                {t('chat.webrtc.joinRoomDesc')}
              </Text>
            </div>
          </div>

          <div className="hig-meeting-features">
            {[features.slice(0, 2), features.slice(2)].map((group) => (
              <Section key={group[0].text}>
                {group.map(({ icon, color, text }) => (
                  <Row key={text} icon={<Glyph icon={icon} size={17} />} iconColor={color} title={text} />
                ))}
              </Section>
            ))}
          </div>
        </div>
      </div>

      <Sheet
        open={showCreateSheet}
        onClose={() => setShowCreateSheet(false)}
        title={t('chat.webrtc.createDialogTitle')}
        footer={
          <>
            <Button variant="plain" onClick={() => setShowCreateSheet(false)}>
              {t('chat.webrtc.cancel')}
            </Button>
            <Button variant="prominent" onClick={handleCreateRoom} disabled={creating}>
              {creating ? t('chat.webrtc.creating') : t('chat.webrtc.createRoom')}
            </Button>
          </>
        }
      >
        <div className="hig-meeting-form" data-testid="meeting-create-sheet">
          <Text as="p" variant="callout" tone="secondary">
            {t('chat.webrtc.createDialogDesc')}
          </Text>
          <AuthField label={t('chat.webrtc.roomNameOptional')} htmlFor="meeting-room-name">
            <TextField id="meeting-room-name" value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder={t('chat.webrtc.myRoom')} maxLength={64} autoComplete="off" />
          </AuthField>
          <AuthField label={t('chat.webrtc.roomPasswordOptional')} htmlFor="meeting-room-password">
            <TextField id="meeting-room-password" type="password" value={roomPassword} onChange={(e) => setRoomPassword(e.target.value)} placeholder={t('chat.webrtc.autoGenerateIfEmpty')} maxLength={64} autoComplete="new-password" />
          </AuthField>
          <SectionHeader>
            {t('chat.webrtc.maxParticipants')}
            <span className="hig-meeting-count">{t('chat.webrtc.people', { count: maxParticipants })}</span>
          </SectionHeader>
          <SegmentedControl
            label={t('chat.webrtc.maxParticipants')}
            options={MAX_PARTICIPANTS.map((value) => ({ value, label: value }))}
            value={maxParticipants}
            onChange={setMaxParticipants}
          />
        </div>
      </Sheet>

      <Sheet
        open={showJoinSheet}
        onClose={() => setShowJoinSheet(false)}
        title={t('chat.webrtc.joinDialogTitle')}
        footer={
          <>
            <Button variant="plain" onClick={() => setShowJoinSheet(false)}>
              {t('chat.webrtc.cancel')}
            </Button>
            <Button variant="prominent" onClick={handleJoinRoom} disabled={joining}>
              {joining ? t('chat.webrtc.joining') : t('chat.webrtc.joinRoom')}
            </Button>
          </>
        }
      >
        <div className="hig-meeting-form" data-testid="meeting-join-sheet">
          <Text as="p" variant="callout" tone="secondary">
            {t('chat.webrtc.joinDialogDesc')}
          </Text>
          <AuthField label={t('chat.webrtc.roomIdRequired')} htmlFor="meeting-room-id" error={joinError ?? undefined}>
            <TextField
              id="meeting-room-id"
              data-testid="meeting-room-id"
              value={joinRoomId}
              onChange={(e) => {
                setJoinRoomId(e.target.value)
                if (joinError) setJoinError(null)
              }}
              placeholder={t('chat.webrtc.enterRoomIdPlaceholder')}
              autoComplete="off"
              maxLength={64}
            />
          </AuthField>
          <AuthField label={`${t('chat.webrtc.password')} · ${t('chat.webrtc.optional')}`} htmlFor="meeting-join-password">
            <TextField id="meeting-join-password" type="password" value={joinPassword} onChange={(e) => setJoinPassword(e.target.value)} placeholder={t('chat.webrtc.enterPasswordIfAny')} autoComplete="off" />
          </AuthField>
          <AuthField label={`${t('chat.webrtc.yourNickname')} · ${t('chat.webrtc.optional')}`} htmlFor="meeting-join-nickname">
            <TextField id="meeting-join-nickname" value={joinNickname} onChange={(e) => setJoinNickname(e.target.value)} placeholder={t('chat.webrtc.guestNamePlaceholder')} maxLength={32} autoComplete="nickname" />
          </AuthField>
        </div>
      </Sheet>
    </div>
  )
}
