'use client'

import type { ReactNode } from 'react'
import { Languages, Monitor, Moon, Sun } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n } from '@/i18n/I18nProvider'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import type { LanguagePreference } from '@/i18n/messages'
import { cn } from '@/lib/utils'

type ThemeOption = 'light' | 'dark' | 'auto'

/** 主题三态切换里那块蓝色高亮的 layoutId：Motion 靠它在两个按钮之间做「滑块」动画 */
const THEME_THUMB_LAYOUT_ID = 'landing-theme-thumb'

/**
 * 主题切换按钮。高亮块只画在「当前选中」的那个按钮里：切换选中项时旧块卸载、新块挂载，
 * Motion 按 layoutId 把两者当成同一个元素，从旧位置滑到新位置——这是 React 组件层的
 * 布局动画，交给 Motion 做；GSAP 在落地页只管和滚动有关的编排。
 */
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
  const reduceMotion = useReducedMotion()

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'relative h-8 w-8',
        active
          ? 'text-primary-foreground hover:bg-transparent hover:text-primary-foreground'
          : 'text-slate-600 dark:text-slate-300',
      )}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
    >
      {active ? (
        <motion.span
          layoutId={THEME_THUMB_LAYOUT_ID}
          className="absolute inset-0 rounded-md bg-primary"
          transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }}
          aria-hidden="true"
        />
      ) : null}
      <span className="relative">{children}</span>
    </Button>
  )
}

export default function LandingControls() {
  const { t } = useI18n()
  const language = useSettingsStore((s) => s.language)
  const theme = useSettingsStore((s) => s.theme)
  const setSetting = useSettingsStore((s) => s.setSetting)

  const themeOptions: ReadonlyArray<{ value: ThemeOption; label: string; Icon: typeof Sun }> = [
    { value: 'light', label: t('landing.controls.themeLight'), Icon: Sun },
    { value: 'dark', label: t('landing.controls.themeDark'), Icon: Moon },
    // 与设置页（AppearanceSection）同一个 key：两个入口在同一种界面语言下说同一套话
    { value: 'auto', label: t('settings.themeAuto'), Icon: Monitor },
  ]

  return (
    <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center gap-2 sm:right-10 sm:top-8">
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/75 px-2 py-1 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/65">
        <Languages className="h-4 w-4 text-slate-600 dark:text-slate-300" />
        <Select value={language} onValueChange={(value) => setSetting('language', value as LanguagePreference)}>
          <SelectTrigger className="h-8 w-[102px] border-none bg-transparent px-1 text-xs tracking-[0.08em] shadow-none focus:ring-0 sm:w-[126px] dark:text-slate-100">
            <SelectValue placeholder={t('landing.controls.language')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">{t('settings.languageOptions.auto')}</SelectItem>
            <SelectItem value="zh-CN">{t('settings.languageOptions.zhCN')}</SelectItem>
            <SelectItem value="en-US">{t('settings.languageOptions.enUS')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white/75 p-1 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/65">
        {themeOptions.map(({ value, label, Icon }) => (
          <ThemeButton
            key={value}
            active={theme === value}
            label={label}
            onClick={() => setSetting('theme', value)}
          >
            <Icon className="h-4 w-4" />
          </ThemeButton>
        ))}
      </div>
    </div>
  )
}
