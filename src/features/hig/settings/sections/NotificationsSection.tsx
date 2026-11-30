/**
 * 通知与提醒（HIG）：总开关 / 提示音开关 / 音量 / 提示音选择（内置 + 自定义上传）。
 * 提示音能力对齐旧版 `SoundSelector`：内置 `water`（静态文件）/ `classic`（Web Audio 合成，没有文件），
 * 自定义提示音存 IndexedDB（`soundLibrary`），支持试听 / 停止 / 删除 / 上传校验（MP3，≤ 2 MB）。
 * 选中即试听（旧版行为）；选中的 `custom-*` 即使文件不在列表里（IndexedDB 不可用）也要有一行对应。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Check, Trash2, Upload, Volume1, Volume2 } from 'lucide-react'
import { playSound } from '@/hooks/useSound'
import { useI18n } from '@/i18n/I18nProvider'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import {
  BUILTIN_SOUNDS,
  DEFAULT_SOUND_ID,
  SoundLibraryError,
  deleteCustom,
  isIndexedDbAvailable,
  listCustom,
  resolveSoundSrc,
  saveCustom,
  type SoundOption,
} from '@/features/settings/sounds/soundLibrary'
import { Button, Glyph, IconButton, Row, Section, SectionFooter, SectionHeader, Sheet, Text, Toggle } from '../../design'
import { SettingsColumn } from '../SettingsFrame'

/** 还没有 i18n 键的文案，先放本地，稍后并入 messages。 */
const LOCAL_TEXT = {
  'zh-CN': {
    loading: '加载中…',
    customTitle: '自定义提示音',
    customHint: 'MP3，不超过 2 MB',
    use: '使用',
    current: '当前提示音',
    missing: '列表里没有这个文件了，可重新上传或换一个',
    done: '完成',
  },
  'en-US': {
    loading: 'Loading…',
    customTitle: 'Custom sound',
    customHint: 'MP3, up to 2 MB',
    use: 'Use',
    current: 'Current sound',
    missing: 'This file is no longer in the list; upload it again or pick another',
    done: 'Done',
  },
} as const

const SOUND_LABEL_KEY: Record<(typeof BUILTIN_SOUNDS)[number]['id'], string> = {
  water: 'shell.settings.sounds.water',
  classic: 'shell.settings.sounds.classic',
}

function soundLabel(sound: SoundOption, t: (key: string) => string): string {
  return sound.kind === 'builtin' ? t(SOUND_LABEL_KEY[sound.id as keyof typeof SOUND_LABEL_KEY]) : sound.name
}

/** 正在播放的音频 + 释放 blob URL 的回调。 */
type Playing = { el: HTMLAudioElement; revoke: () => void }

/**
 * 试听：内置 `classic` 走 Web Audio（没有文件），其余先解析出 src（自定义是 blob URL）再播。
 * `tokenRef` 防止连点时的旧结果落地（解析是异步的）；组件卸载时停止并释放。
 */
function useSoundPreview(volume: number) {
  const [playingId, setPlayingId] = useState<string | null>(null)
  const audioRef = useRef<Playing | null>(null)
  const tokenRef = useRef(0)

  const stop = useCallback(() => {
    const current = audioRef.current
    audioRef.current = null
    tokenRef.current += 1
    if (current) {
      current.el.pause()
      current.revoke()
    }
    setPlayingId(null)
  }, [])

  const play = useCallback(
    async (id: string) => {
      stop()
      const token = tokenRef.current
      if (id === 'classic') {
        playSound('message')
        return
      }
      const resolved = await resolveSoundSrc(id).catch(() => null)
      if (token !== tokenRef.current) {
        resolved?.revoke()
        return
      }
      if (!resolved) return
      const el = new Audio(resolved.src)
      el.volume = volume
      audioRef.current = { el, revoke: resolved.revoke }
      const finish = () => stop()
      el.addEventListener('ended', finish)
      el.addEventListener('error', finish)
      setPlayingId(id)
      await el.play().catch(stop)
    },
    [stop, volume],
  )

  useEffect(() => stop, [stop])

  return { playingId, play, stop }
}

function SoundSheet({
  open,
  onClose,
  preview,
  t,
  locale,
}: {
  open: boolean
  onClose: () => void
  preview: ReturnType<typeof useSoundPreview>
  t: (key: string, params?: Record<string, string | number>) => string
  locale: 'zh-CN' | 'en-US'
}) {
  const text = LOCAL_TEXT[locale]
  const selected = useSettingsStore((s) => s.notificationSound)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const [custom, setCustom] = useState<SoundOption[] | null>(null)
  const [available, setAvailable] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { playingId, play, stop } = preview

  const libraryMessage = useCallback(
    (err: unknown): string => {
      if (err instanceof SoundLibraryError) {
        if (err.code === 'type') return t('shell.settings.sounds.errType')
        if (err.code === 'size') return t('shell.settings.sounds.errSize')
        return t('shell.settings.sounds.errUnavailable')
      }
      return t('shell.settings.sounds.loadFailed')
    },
    [t],
  )

  const load = useCallback(async () => {
    setAvailable(isIndexedDbAvailable())
    try {
      setCustom(await listCustom())
    } catch (err) {
      setCustom([])
      setError(libraryMessage(err))
    }
  }, [libraryMessage])

  // 每次打开都重新列一遍（别处可能已经上传 / 删除），关闭时停止试听。
  useEffect(() => {
    if (!open) return
    setError(null)
    setConfirmId(null)
    void load()
    return () => stop()
  }, [open, load, stop])

  const select = (id: string) => {
    setSetting('notificationSound', id)
    void play(id)
  }

  const upload = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const saved = await saveCustom(file)
      setCustom((prev) => [...(prev ?? []), saved])
      select(saved.id)
    } catch (err) {
      setError(libraryMessage(err))
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const remove = async (id: string) => {
    setConfirmId(null)
    try {
      await deleteCustom(id)
      setCustom((prev) => (prev ?? []).filter((sound) => sound.id !== id))
      if (selected === id) setSetting('notificationSound', DEFAULT_SOUND_ID)
      if (playingId === id) stop()
    } catch (err) {
      setError(`${t('shell.settings.sounds.deleteFailed')}: ${libraryMessage(err)}`)
    }
  }

  // 选中的自定义音不在列表里（IndexedDB 不可用 / 文件被清）：补一行占位，保证「选中有对应行」。
  const options = [...BUILTIN_SOUNDS, ...(custom ?? [])]
  const selectedMissing = selected.startsWith('custom-') && !options.some((sound) => sound.id === selected)
  if (selectedMissing) options.push({ id: selected, name: t('shell.settings.sounds.custom'), kind: 'custom', src: null })

  return (
    <Sheet open={open} onClose={onClose} title={t('shell.settings.sounds.title')} footer={<Button onClick={onClose}>{text.done}</Button>}>
      <Section data-testid="sound-list">
        {custom === null ? <SectionFooter>{text.loading}</SectionFooter> : null}
        {options.map((sound) => {
          const isSelected = sound.id === selected
          return (
            <Row
              key={sound.id}
              title={soundLabel(sound, t)}
              subtitle={isSelected ? text.current : undefined}
              chevron={false}
              accessory={
                <>
                  <Button variant="gray" size="small" disabled={playingId !== null && playingId !== sound.id} onClick={() => void (playingId === sound.id ? stop() : play(sound.id))}>
                    {playingId === sound.id ? t('shell.settings.sounds.stop') : t('shell.settings.sounds.preview')}
                  </Button>
                  {confirmId === sound.id ? (
                    <>
                      <Button variant="prominent" size="small" destructive onClick={() => void remove(sound.id)}>
                        {t('shell.settings.sounds.confirm')}
                      </Button>
                      <Button variant="plain" size="small" onClick={() => setConfirmId(null)}>
                        {t('shell.settings.sounds.cancel')}
                      </Button>
                    </>
                  ) : sound.kind === 'custom' ? (
                    <IconButton label={t('shell.settings.sounds.del')} variant="gray" onClick={() => setConfirmId(sound.id)}>
                      <Glyph icon={Trash2} size={17} />
                    </IconButton>
                  ) : null}
                  <IconButton label={text.use} variant={isSelected ? 'prominent' : 'gray'} aria-pressed={isSelected} disabled={isSelected} onClick={() => select(sound.id)}>
                    <Glyph icon={Check} size={17} />
                  </IconButton>
                </>
              }
            />
          )
        })}
        {available ? (
          <Row
            className="hig-settings-segment-row"
            title={text.customTitle}
            subtitle={text.customHint}
            icon={<Glyph icon={Upload} size={17} />}
            iconColor="var(--sys-gray)"
            chevron={false}
            accessory={
              <Button variant="gray" size="small" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
                {uploading ? t('shell.settings.sounds.uploading') : t('shell.settings.sounds.upload')}
              </Button>
            }
          />
        ) : (
          <SectionFooter>
            <Text as="span" variant="footnote" tone="secondary">
              {t('shell.settings.sounds.errUnavailable')}
            </Text>
          </SectionFooter>
        )}
        {selectedMissing ? (
          <SectionFooter>
            <Text as="span" variant="footnote" tone="secondary">
              {text.missing}
            </Text>
          </SectionFooter>
        ) : null}
        {error ? (
          <p role="alert" className="hig-section-footer hig-settings-state">
            <Text as="span" variant="footnote" className="hig-settings-state-error">
              {error}
            </Text>
          </p>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/mpeg"
          className="hig-settings-file-input"
          aria-label={t('shell.settings.sounds.upload')}
          disabled={uploading || !available}
          onChange={(e) => void upload(e.target.files?.[0])}
        />
      </Section>
    </Sheet>
  )
}

export default function NotificationsSection() {
  const { t, locale } = useI18n()
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled)
  const soundEnabled = useSettingsStore((s) => s.soundEnabled)
  const soundVolume = useSettingsStore((s) => s.soundVolume)
  const notificationSound = useSettingsStore((s) => s.notificationSound)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const [pickerOpen, setPickerOpen] = useState(false)
  const preview = useSoundPreview(soundVolume)
  const { playingId, play, stop } = preview

  const volumePercent = Math.round(soundVolume * 100)
  const selectedLabel = soundLabel(
    BUILTIN_SOUNDS.find((sound) => sound.id === notificationSound) ?? { id: notificationSound, name: t('shell.settings.sounds.custom'), kind: 'custom', src: null },
    t,
  )

  return (
    <SettingsColumn>
      <SectionHeader>{t('shell.settings.notifications')}</SectionHeader>
      <Section>
        <Row title={t('shell.settings.notify')} subtitle={t('settings.pushNotifyDesc')} icon={<Glyph icon={Bell} size={17} />} iconColor="var(--sys-red)" chevron={false} accessory={<Toggle label={t('shell.settings.notify')} checked={notificationsEnabled} onChange={(checked) => setSetting('notificationsEnabled', checked)} />} />
        <Row title={t('shell.settings.sound')} subtitle={t('settings.soundNotifyDesc')} icon={<Glyph icon={Volume2} size={17} />} iconColor="var(--sys-orange)" chevron={false} accessory={<Toggle label={t('shell.settings.sound')} checked={soundEnabled} onChange={(checked) => setSetting('soundEnabled', checked)} />} />
        <Row title={t('shell.settings.volume')} subtitle={`${volumePercent}%`} icon={<Glyph icon={Volume1} size={17} />} iconColor="var(--sys-yellow)" chevron={false} disabled={!soundEnabled} accessory={<input className="hig-range" type="range" min={0} max={100} step={5} aria-label={t('shell.settings.volume')} disabled={!soundEnabled} value={volumePercent} onChange={(e) => setSetting('soundVolume', Number(e.target.value) / 100)} />} />
      </Section>

      <SectionHeader>{t('shell.settings.sounds.title')}</SectionHeader>
      <Section>
        <Row title={t('shell.settings.sounds.title')} subtitle={selectedLabel} icon={<Glyph icon={Volume1} size={17} />} iconColor="var(--sys-pink)" disabled={!soundEnabled} onClick={() => setPickerOpen(true)} />
        <Row
          title={t('shell.settings.sounds.preview')}
          subtitle={t('shell.settings.sounds.hint')}
          chevron={false}
          accessory={
            <Button variant="gray" size="small" disabled={!soundEnabled} onClick={() => void (playingId === notificationSound ? stop() : play(notificationSound))}>
              {playingId === notificationSound ? t('shell.settings.sounds.stop') : t('shell.settings.sounds.preview')}
            </Button>
          }
        />
      </Section>

      <SoundSheet open={pickerOpen} onClose={() => setPickerOpen(false)} preview={preview} t={t} locale={locale} />
    </SettingsColumn>
  )
}
