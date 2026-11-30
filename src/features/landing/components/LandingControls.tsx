'use client'

import type { ReactNode } from 'react'
import { ChevronDown, Languages, Monitor, Moon, Sun } from 'lucide-react'
import { m } from 'motion/react'
import { iconProps } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import type { LanguagePreference } from '@/i18n/messages'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { useReduceMotion } from './useReduceMotion'

type ThemeOption = 'light' | 'dark' | 'auto'

/**
 * 主题按钮的槽位间距：按钮 32px + 间距 4px。高亮块只有一个，按「第几个选中」用 spring 平移过去。
 *
 * 不用 layoutId：那是 Motion 的布局投影，会把 projection 那一大块代码拉进首屏包；
 * 三个并排的固定槽位，一个 x 位移就够了。组件层的过渡交给 Motion，GSAP 在落地页只管和滚动有关的编排。
 */
const THEME_SLOT_PITCH = 36

function ThemeButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="hig-icon-btn hig-pressable landing-theme-btn"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/**
 * 语言 + 主题控件。行为和之前完全一样（语言写进设置里的 language，主题写进 theme），
 * 只是换成了 HIG 玻璃：语言是一个原生 <select> 套在玻璃胶囊里（不用 Radix Select，少一份首屏 JS），
 * 主题是三个 32px 的圆形图标按钮 + 一个平移的高亮块。
 */
export default function LandingControls() {
  const { t } = useI18n()
  const language = useSettingsStore((s) => s.language)
  const theme = useSettingsStore((s) => s.theme)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const reduceMotion = useReduceMotion()

  const themeOptions: ReadonlyArray<{ value: ThemeOption; label: string; Icon: typeof Sun }> = [
    { value: 'light', label: t('landing.controls.themeLight'), Icon: Sun },
    { value: 'dark', label: t('landing.controls.themeDark'), Icon: Moon },
    // 与设置页（AppearanceSection）同一个 key：两个入口在同一种界面语言下说同一套话
    { value: 'auto', label: t('settings.themeAuto'), Icon: Monitor },
  ]
  const themeIndex = Math.max(
    themeOptions.findIndex((option) => option.value === theme),
    0,
  )

  return (
    <div className="landing-controls">
      <label className="hig-glass landing-lang">
        <Languages {...iconProps(17)} />
        <select
          className="landing-lang-select"
          aria-label={t('landing.controls.language')}
          value={language}
          onChange={(event) => setSetting('language', event.target.value as LanguagePreference)}
        >
          <option value="auto">{t('settings.languageOptions.auto')}</option>
          <option value="zh-CN">{t('settings.languageOptions.zhCN')}</option>
          <option value="en-US">{t('settings.languageOptions.enUS')}</option>
        </select>
        <ChevronDown {...iconProps(17)} />
      </label>

      <div className="hig-glass landing-theme">
        {/* 高亮块压在按钮下面：按钮自己是透明底，图标颜色随选中态切换 */}
        <m.span
          className="landing-theme-thumb"
          // initial={false}：首帧直接落在当前主题的槽位，不要每次打开页面都从「浅色」滑过去
          initial={false}
          animate={{ x: themeIndex * THEME_SLOT_PITCH }}
          transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }}
          aria-hidden="true"
        />
        {themeOptions.map(({ value, label, Icon }) => (
          <ThemeButton key={value} active={theme === value} label={label} onClick={() => setSetting('theme', value)}>
            <Icon {...iconProps(17)} />
          </ThemeButton>
        ))}
      </div>
    </div>
  )
}
