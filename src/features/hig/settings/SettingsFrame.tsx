import type { ReactNode } from 'react'
import { Bell, Blocks, Info, Palette, UserRound, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useI18n } from '@/i18n/I18nProvider'
import type { SettingsSection } from '@/lib/routes'
import { Glyph, Text } from '../design'
import { UserAvatar } from '../framework/UserAvatar'
import { UI_ROUTES, uiSettingsPath } from '../framework/routes'
import './settings.css'

/** HIG 设置页自有的文案（没有 i18n 键的部分）。 */
export const SETTINGS_TEXT = {
  'zh-CN': {
    effects: '效果',
    effectsHint: '关闭后界面过渡与动画会被禁用。',
    languageHint: '切换语言后，界面文案会立即更新。',
    unknownSection: '没有这个设置页面',
    unknownSectionHint: '这个分类不存在，请从左侧列表选择。',
    buildTime: '构建时间',
    intro: '统一通信工作台。即时消息、AI 助手、会议协作集中在一个应用中。',
    sessions: '会话',
  },
  'en-US': {
    effects: 'Effects',
    effectsHint: 'Turn off to disable transitions and animations.',
    languageHint: 'Interface text updates immediately after switching.',
    unknownSection: 'No such settings page',
    unknownSectionHint: 'This category does not exist. Pick one from the list.',
    buildTime: 'Build time',
    intro: 'A unified communication workspace for chat, AI and meetings.',
    sessions: 'Sessions',
  },
} as const

export function useSettingsText() {
  const { locale } = useI18n()
  return SETTINGS_TEXT[locale] ?? SETTINGS_TEXT['zh-CN']
}

/** 五个分类：路由顺序、图标、侧栏色块颜色。 */
export const SETTINGS_NAV: readonly { id: SettingsSection; labelKey: string; icon: LucideIcon; color: string }[] = [
  { id: 'appearance', labelKey: 'shell.settings.appearance', icon: Palette, color: 'var(--sys-purple)' },
  { id: 'notifications', labelKey: 'shell.settings.notifications', icon: Bell, color: 'var(--sys-red)' },
  { id: 'account', labelKey: 'shell.settings.account', icon: UserRound, color: 'var(--sys-blue)' },
  { id: 'apps', labelKey: 'shell.settings.apps', icon: Blocks, color: 'var(--sys-orange)' },
  { id: 'about', labelKey: 'shell.settings.about', icon: Info, color: 'var(--sys-gray)' },
]

export function sectionLabel(id: SettingsSection, t: (key: string) => string): string {
  return t(SETTINGS_NAV.find((item) => item.id === id)?.labelKey ?? 'shell.settings.title')
}

/** 左侧分类栏：顶部是账户卡片，下面是分类列表（macOS 系统设置的样子）。 */
export function SettingsNav({ current, onSelect }: { current: SettingsSection; onSelect: (section: SettingsSection) => void }) {
  const { t } = useI18n()
  const user = useAuthStore((s) => s.user)
  const profile = useProfileStore((s) => s.profile)
  const name = profile?.user_nickname ?? user?.nickname ?? user?.user_id ?? ''
  const email = profile?.user_email ?? user?.email ?? user?.user_id ?? ''
  return (
    <nav className="hig-settings-nav" aria-label={t('shell.settings.title')}>
      {/* 真链接而不是 button：能右键新标签打开、能被读屏软件当导航念出来（导航轨同样处理） */}
      <Link to={UI_ROUTES.profile} className="hig-settings-account">
        <UserAvatar name={name} src={profile?.user_avatar_url ?? user?.avatar_url} size={44} />
        <span className="hig-row-main">
          <span className="hig-row-title">{name || t('profile.defaultName')}</span>
          {email ? <span className="hig-row-subtitle hig-truncate">{email}</span> : null}
        </span>
      </Link>
      {SETTINGS_NAV.map((item) => {
        const selected = item.id === current
        return (
          <Link key={item.id} to={uiSettingsPath(item.id)} className="hig-settings-nav-item" aria-current={selected ? 'page' : undefined} data-selected={selected ? 'true' : undefined} onClick={() => onSelect(item.id)}>
            <span className="hig-row-icon" style={{ background: selected ? 'rgba(255,255,255,.28)' : item.color }}>
              <Glyph icon={item.icon} size={17} />
            </span>
            {t(item.labelKey)}
          </Link>
        )
      })}
    </nav>
  )
}

/** 右侧顶部的标题行：28px 大标题 + 右侧的工具位（手机上放分类菜单）。 */
export function SettingsHeader({ title, tools }: { title: ReactNode; tools?: ReactNode }) {
  return (
    <header className="hig-settings-header">
      <Text as="h1" variant="title1" className="hig-title1">
        {title}
      </Text>
      {tools ? (
        <>
          <span className="hig-settings-header-flex" />
          {tools}
        </>
      ) : null}
    </header>
  )
}

export function SettingsColumn({ children }: { children: ReactNode }) {
  return <div className="hig-settings-column">{children}</div>
}
