import { Languages, Sparkles, SunMoon } from 'lucide-react'
import { useI18n } from '@/i18n/I18nProvider'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { Glyph, Row, Section, SectionFooter, SectionHeader, SegmentedControl, Toggle } from '../../design'
import { SettingsColumn, useSettingsText } from '../SettingsFrame'

const THEME_OPTIONS = [
  { value: 'light', labelKey: 'shell.settings.themeLight' },
  { value: 'dark', labelKey: 'shell.settings.themeDark' },
  { value: 'auto', labelKey: 'shell.settings.themeAuto' },
] as const

const LANGUAGE_OPTIONS = [
  { value: 'auto', labelKey: 'settings.languageOptions.auto' },
  { value: 'zh-CN', labelKey: 'settings.languageOptions.zhCN' },
  { value: 'en-US', labelKey: 'settings.languageOptions.enUS' },
] as const

export default function AppearanceSection() {
  const { t } = useI18n()
  const text = useSettingsText()
  const theme = useSettingsStore((s) => s.theme)
  const language = useSettingsStore((s) => s.language)
  const animationsEnabled = useSettingsStore((s) => s.animationsEnabled)
  const setSetting = useSettingsStore((s) => s.setSetting)

  return (
    <SettingsColumn>
      <SectionHeader>{t('shell.settings.theme')}</SectionHeader>
      <Section>
        <Row
          className="hig-settings-segment-row"
          title={t('shell.settings.theme')}
          icon={<Glyph icon={SunMoon} size={17} />}
          iconColor="var(--sys-indigo)"
          chevron={false}
          accessory={
            <SegmentedControl
              label={t('shell.settings.theme')}
              options={THEME_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
              value={theme}
              onChange={(value) => setSetting('theme', value)}
            />
          }
        />
      </Section>
      <SectionHeader>{t('shell.settings.language')}</SectionHeader>
      <Section>
        <Row
          className="hig-settings-segment-row"
          title={t('shell.settings.language')}
          icon={<Glyph icon={Languages} size={17} />}
          iconColor="var(--sys-teal)"
          chevron={false}
          accessory={
            <SegmentedControl
              label={t('shell.settings.language')}
              options={LANGUAGE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
              value={language}
              onChange={(value) => setSetting('language', value)}
            />
          }
        />
      </Section>
      <SectionFooter>{text.languageHint}</SectionFooter>
      <SectionHeader>{text.effects}</SectionHeader>
      <Section>
        <Row
          title={t('shell.settings.animations')}
          subtitle={t('settings.uiAnimationDesc')}
          icon={<Glyph icon={Sparkles} size={17} />}
          iconColor="var(--sys-pink)"
          chevron={false}
          accessory={<Toggle label={t('shell.settings.animations')} checked={animationsEnabled} onChange={(value) => setSetting('animationsEnabled', value)} />}
        />
      </Section>
      <SectionFooter>{text.effectsHint}</SectionFooter>
    </SettingsColumn>
  )
}
