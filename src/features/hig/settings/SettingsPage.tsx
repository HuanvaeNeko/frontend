/**
 * 设置页（HIG / macOS 系统设置风格）：左侧分类栏 + 右侧 28px 标题与分组卡片。
 * 宽屏（≥768）在面板内画分类栏；手机折叠（useShellFold === 'phone'）时分类收进标题右侧的菜单。
 * 由 `ui.settings.$section.tsx` 传入 section；未知分类兜底到空状态。
 */
import type { ComponentType } from 'react'
import { Ellipsis } from 'lucide-react'
import { isSettingsSection, type SettingsSection } from '@/lib/routes'
import { useShellFold } from '@/components/shell/useShellFold'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { Button, Glyph, IconButton, Menu } from '../design'
import { UiEmptyPane } from '../framework'
import { UI_DEFAULT_SETTINGS_SECTION, uiSettingsPath } from '../framework/routes'
import { SETTINGS_NAV, SettingsHeader, SettingsNav, sectionLabel, useSettingsText } from './SettingsFrame'
import AboutSection from './sections/AboutSection'
import AccountSection from './sections/AccountSection'
import AppearanceSection from './sections/AppearanceSection'
import AppsSection from './sections/AppsSection'
import NotificationsSection from './sections/NotificationsSection'

const SECTIONS: Record<SettingsSection, ComponentType> = {
  appearance: AppearanceSection,
  notifications: NotificationsSection,
  account: AccountSection,
  apps: AppsSection,
  about: AboutSection,
}

export default function SettingsPage({ section }: { section: string }) {
  const { t } = useI18n()
  const text = useSettingsText()
  const router = useRouter()
  const fold = useShellFold()

  if (!isSettingsSection(section)) {
    return (
      <UiEmptyPane
        title={text.unknownSection}
        action={
          <Button variant="prominent" size="large" onClick={() => router.push(uiSettingsPath(UI_DEFAULT_SETTINGS_SECTION))}>
            {sectionLabel(UI_DEFAULT_SETTINGS_SECTION, t)}
          </Button>
        }
      >
        {text.unknownSectionHint}
      </UiEmptyPane>
    )
  }

  const go = (next: SettingsSection) => router.push(uiSettingsPath(next))
  const Content = SECTIONS[section]
  const phone = fold === 'phone'

  return (
    <div className="hig-settings" data-testid="ui-settings-section">
      {phone ? null : <SettingsNav current={section} onSelect={go} />}
      <div className="hig-settings-content">
        <SettingsHeader
          title={sectionLabel(section, t)}
          tools={
            phone ? (
              <Menu items={SETTINGS_NAV.map((item) => ({ id: item.id, label: t(item.labelKey), icon: <Glyph icon={item.icon} size={17} /> }))} onSelect={(id) => go(id as SettingsSection)} align="end">
                {({ toggle, triggerProps }) => (
                  <IconButton label={t('shell.settings.title')} {...triggerProps} onClick={toggle}>
                    <Glyph icon={Ellipsis} size={20} />
                  </IconButton>
                )}
              </Menu>
            ) : undefined
          }
        />
        <div className="hig-pane-body hig-settings-body">
          <Content />
        </div>
      </div>
    </div>
  )
}
