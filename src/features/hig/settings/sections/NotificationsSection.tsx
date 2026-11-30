import { useEffect, useRef, useState } from 'react'
import { Bell, Volume1, Volume2 } from 'lucide-react'
import { playSound } from '@/hooks/useSound'
import { useI18n } from '@/i18n/I18nProvider'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { BUILTIN_SOUNDS } from '@/features/settings/sounds/soundLibrary'
import { Button, Glyph, Row, Section, SectionHeader, SegmentedControl, Toggle } from '../../design'
import { SettingsColumn } from '../SettingsFrame'

const SOUND_LABEL_KEY: Record<string, string> = { water: 'shell.settings.sounds.water', classic: 'shell.settings.sounds.classic' }

export default function NotificationsSection() {
  const { t } = useI18n()
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled)
  const soundEnabled = useSettingsStore((s) => s.soundEnabled)
  const soundVolume = useSettingsStore((s) => s.soundVolume)
  const notificationSound = useSettingsStore((s) => s.notificationSound)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const [previewing, setPreviewing] = useState(false)
  const previewRef = useRef<HTMLAudioElement | null>(null)

  const stopPreview = () => {
    previewRef.current?.pause()
    previewRef.current = null
    setPreviewing(false)
  }
  // 卸载时停掉试听
  useEffect(() => () => previewRef.current?.pause(), [])

  const startPreview = () => {
    stopPreview()
    const option = BUILTIN_SOUNDS.find((item) => item.id === notificationSound)
    if (!option?.src) {
      void playSound('message')
      return
    }
    const audio = new Audio(option.src)
    audio.volume = soundVolume
    previewRef.current = audio
    setPreviewing(true)
    audio.addEventListener('ended', () => setPreviewing(false))
    audio.addEventListener('error', () => setPreviewing(false))
    audio.play().catch(() => setPreviewing(false))
  }

  const volumePercent = Math.round(soundVolume * 100)

  return (
    <SettingsColumn>
      <SectionHeader>{t('shell.settings.notifications')}</SectionHeader>
      <Section>
        <Row
          title={t('shell.settings.notify')}
          subtitle={t('settings.pushNotifyDesc')}
          icon={<Glyph icon={Bell} size={17} />}
          iconColor="var(--sys-red)"
          chevron={false}
          accessory={<Toggle label={t('shell.settings.notify')} checked={notificationsEnabled} onChange={(value) => setSetting('notificationsEnabled', value)} />}
        />
        <Row
          title={t('shell.settings.sound')}
          subtitle={t('settings.soundNotifyDesc')}
          icon={<Glyph icon={Volume2} size={17} />}
          iconColor="var(--sys-orange)"
          chevron={false}
          accessory={<Toggle label={t('shell.settings.sound')} checked={soundEnabled} onChange={(value) => setSetting('soundEnabled', value)} />}
        />
        <Row
          title={t('shell.settings.volume')}
          subtitle={`${volumePercent}%`}
          icon={<Glyph icon={Volume1} size={17} />}
          iconColor="var(--sys-yellow)"
          chevron={false}
          accessory={
            <input
              className="hig-range"
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label={t('shell.settings.volume')}
              value={volumePercent}
              disabled={!soundEnabled}
              onChange={(e) => setSetting('soundVolume', Number(e.target.value) / 100)}
            />
          }
        />
      </Section>
      <SectionHeader>{t('shell.settings.sounds.title')}</SectionHeader>
      <Section>
        <Row
          className="hig-settings-segment-row"
          title={t('shell.settings.sounds.title')}
          icon={<Glyph icon={Volume1} size={17} />}
          iconColor="var(--sys-pink)"
          chevron={false}
          accessory={
            <SegmentedControl
              label={t('shell.settings.sounds.title')}
              disabled={!soundEnabled}
              options={BUILTIN_SOUNDS.filter((item) => item.id in SOUND_LABEL_KEY).map((item) => ({ value: item.id, label: t(SOUND_LABEL_KEY[item.id]) }))}
              value={notificationSound}
              onChange={(value) => setSetting('notificationSound', value)}
            />
          }
        />
        <Row
          title={t('shell.settings.sounds.preview')}
          subtitle={t('shell.settings.sounds.hint')}
          chevron={false}
          accessory={
            <Button variant="gray" size="small" disabled={!soundEnabled} onClick={previewing ? stopPreview : startPreview}>
              {previewing ? t('shell.settings.sounds.stop') : t('shell.settings.sounds.preview')}
            </Button>
          }
        />
      </Section>
    </SettingsColumn>
  )
}
