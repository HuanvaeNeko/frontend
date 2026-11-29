import { LogOut, MessageCircle, Settings, Sparkles, User, Users, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter, usePathname } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { useShellFold } from '@/components/shell/useShellFold'
import { Alert, Button, IconButton, LiquidGlass, Menu, TabBar, Text, iconProps } from '../design'
import { UserAvatar } from './UserAvatar'
import { UI_ROUTES } from './routes'
import { UiSpinner } from './panes'
import { useUiBootstrap } from './useUiBootstrap'

/** 预览版壳自己的几句文案：正式的 i18n 词表里没有对应 key，先在这里就地双语。 */
const UI_TEXT = {
  'zh-CN': { navLabel: '主导航', backToClassic: '回到旧版界面', loading: '正在连接…' },
  'en-US': { navLabel: 'Main navigation', backToClassic: 'Back to the classic UI', loading: 'Connecting…' },
} as const

function useUiText() {
  const { locale } = useI18n()
  return UI_TEXT[locale] ?? UI_TEXT['zh-CN']
}

const NAV_ITEMS: readonly { key: string; to: string; icon: LucideIcon; labelKey: 'shell.nav.chat' | 'shell.nav.contacts' | 'shell.nav.ai' | 'shell.nav.settings' }[] = [
  { key: 'chat', to: UI_ROUTES.chat, icon: MessageCircle, labelKey: 'shell.nav.chat' },
  { key: 'contacts', to: UI_ROUTES.contacts, icon: Users, labelKey: 'shell.nav.contacts' },
  { key: 'ai', to: UI_ROUTES.ai, icon: Sparkles, labelKey: 'shell.nav.ai' },
  { key: 'settings', to: UI_ROUTES.settings, icon: Settings, labelKey: 'shell.nav.settings' },
]

/** 等会话恢复时的占位：和真壳同一套壁纸 + 玻璃，只是内容换成活动指示器。 */
export function UiBootFallback({ label }: { label?: string }) {
  const text = useUiText()
  return (
    <div data-ui-boot="pending" className="hig-window">
      <LiquidGlass as="nav" className="hig-sidebar-rail" aria-hidden="true" />
      <main className="hig-pane">
        <div className="hig-pane-body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <UiSpinner />
          <Text variant="subheadline" tone="secondary">
            {label ?? text.loading}
          </Text>
        </div>
      </main>
    </div>
  )
}

/** 受保护页面的统一外壳：守卫 + 导航 + 可选列表栏 + 内容栏。 */
export function UiShell({ list, children }: { list?: ReactNode; children: ReactNode }) {
  return (
    <UiProtected>
      <ShellFrame list={list}>{children}</ShellFrame>
    </UiProtected>
  )
}

/** 只要守卫不要壳的页面用这个。 */
export function UiProtected({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  return (
    <ProtectedRoute
      unauthenticatedRoute={UI_ROUTES.auth.login}
      fallback={<UiBootFallback />}
      renderError={(retry) => (
        <div className="hig-window">
          <main className="hig-pane">
            <div className="hig-pane-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, textAlign: 'center' }}>
              <Text variant="title3">{t('shell.list.retry')}</Text>
              <Button variant="prominent" onClick={retry}>
                {t('shell.list.retry')}
              </Button>
            </div>
          </main>
        </div>
      )}
    >
      {children}
    </ProtectedRoute>
  )
}

/**
 * 壳的三种形态（HIG《Sidebars》《Tab bars》，断点和现网的 AppShell 一致）：
 * - 桌面（≥1024）：浮在壁纸上的玻璃导航轨 + 可选的玻璃列表栏 + 实底内容面板，窗口内边距 8px。
 * - 平板（768–1023）：导航轨 + 内容面板，列表栏由页面自己决定要不要。
 * - 手机（<768）：内容面板铺满，底部一块悬浮玻璃标签栏。
 */
function ShellFrame({ list, children }: { list?: ReactNode; children: ReactNode }) {
  useUiBootstrap()
  const { t } = useI18n()
  const text = useUiText()
  const pathname = usePathname()
  const router = useRouter()
  const fold = useShellFold()
  // /ui/chat/f-xxx 也算选中「消息」：按前缀匹配，但 /ui 本身不算。
  const activeKey = NAV_ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.key ?? 'chat'

  if (fold === 'phone') {
    return (
      <div className="hig-window">
        <main className="hig-pane" data-testid="ui-content-column">
          {children}
        </main>
        <TabBar
          tabs={NAV_ITEMS.map((item) => ({ value: item.key, label: t(item.labelKey), icon: item.icon }))}
          value={activeKey}
          onChange={(key) => {
            const item = NAV_ITEMS.find((candidate) => candidate.key === key)
            if (item) router.push(item.to)
          }}
        />
      </div>
    )
  }

  return (
    <div className="hig-window">
      <LiquidGlass as="nav" className="hig-sidebar-rail" lens aria-label={text.navLabel} data-testid="ui-rail">
        {NAV_ITEMS.map((item) => {
          const active = item.key === activeKey
          const label = t(item.labelKey)
          return (
            <button
              key={item.key}
              type="button"
              className="hig-sidebar-rail-item"
              data-selected={active ? 'true' : undefined}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              title={label}
              onClick={() => router.push(item.to)}
            >
              <item.icon {...iconProps(24, active)} />
            </button>
          )
        })}
        <span style={{ flex: 1 }} />
        <UserMenu />
      </LiquidGlass>
      {list ? (
        <section className="hig-sidebar hig-glass" data-testid="ui-list-column">
          {list}
        </section>
      ) : null}
      <main className="hig-pane" data-testid="ui-content-column">
        {children}
      </main>
    </div>
  )
}

function UserMenu() {
  const { t } = useI18n()
  const text = useUiText()
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const profile = useProfileStore((s) => s.profile)
  const logout = useAuthStore((s) => s.logout)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const name = profile?.user_nickname ?? user?.nickname ?? ''
  const avatar = profile?.user_avatar_url ?? user?.avatar_url

  return (
    <>
      <Menu
        align="start"
        items={[
          { id: 'profile', label: t('shell.nav.profile'), icon: <User {...iconProps(17)} /> },
          { id: 'classic', label: text.backToClassic },
          { id: 'logout', label: t('shell.logoutConfirm.confirm'), icon: <LogOut {...iconProps(17)} />, destructive: true, separatorBefore: true },
        ]}
        onSelect={(id) => {
          if (id === 'profile') router.push(UI_ROUTES.profile)
          if (id === 'classic') router.push(ROUTES.app.chat)
          if (id === 'logout') setConfirmOpen(true)
        }}
      >
        {({ toggle, triggerProps }) => (
          <IconButton label={t('shell.nav.profile')} {...triggerProps} onClick={toggle} style={{ width: 42, height: 42 }}>
            <UserAvatar name={name} src={avatar} size={30} />
          </IconButton>
        )}
      </Menu>
      <Alert
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('shell.logoutConfirm.title')}
        message={t('shell.logoutConfirm.description')}
        actions={[
          { label: t('shell.logoutConfirm.cancel'), style: 'cancel' },
          { label: t('shell.logoutConfirm.confirm'), onClick: () => void logout() },
        ]}
      />
    </>
  )
}
