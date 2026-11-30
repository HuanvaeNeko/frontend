'use client'

import type { ReactNode } from 'react'
import { Languages, Monitor, Moon, Sun } from 'lucide-react'
import { m, useReducedMotion } from 'motion/react'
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
      <span className="relative">{children}</span>
    </Button>
  )
}

export default function LandingControls() {
  const { t } = useI18n()
  const language = useSettingsStore((s) => s.language)
  const theme = useSettingsStore((s) => s.theme)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const reduceMotion = useReducedMotion()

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

      <div className="relative flex items-center gap-1 rounded-xl border border-slate-200 bg-white/75 p-1 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/65">
        {/* 高亮块压在按钮下面：按钮自己是透明底，图标颜色随选中态切换 */}
        <m.span
          className="pointer-events-none absolute left-1 top-1 h-8 w-8 rounded-md bg-primary"
          // initial={false}：首帧直接落在当前主题的槽位，不要每次打开页面都从「浅色」滑过去
          initial={false}
          animate={{ x: Math.max(themeOptions.findIndex((option) => option.value === theme), 0) * THEME_SLOT_PITCH }}
          transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 42 }}
          aria-hidden="true"
        />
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
