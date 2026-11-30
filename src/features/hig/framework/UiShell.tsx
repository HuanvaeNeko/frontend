import { Bot, Folder, LayoutGrid, LogOut, MessageCircle, Settings, Sparkles, User, Users, Video, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter, usePathname } from '@/lib/navigation'
import { useShellFold } from '@/components/shell/useShellFold'
import { Alert, Button, IconButton, LiquidGlass, Menu, TabBar, Text, iconProps } from '../design'
import { UserAvatar } from './UserAvatar'
import { UI_ROUTES } from './routes'
import { useUiBootstrap } from './useUiBootstrap'

/** 壳自己的几句文案：正式的 i18n 词表里没有对应 key，先在这里就地双语。 */
const UI_TEXT = {
  'zh-CN': { navLabel: '主导航', loading: '正在连接…' },
  'en-US': { navLabel: 'Main navigation', loading: 'Connecting…' },
} as const

function useUiText() {
  const { locale } = useI18n()
  return UI_TEXT[locale] ?? UI_TEXT['zh-CN']
}

type NavLabelKey = 'shell.nav.chat' | 'shell.nav.contacts' | 'shell.nav.ai' | 'shell.nav.settings' | 'shell.nav.files' | 'shell.nav.meeting' | 'shell.nav.bots' | 'shell.nav.miniapps'

/** 导航轨上的全部入口（桌面 / 平板）。手机标签栏放不下这么多，见 PHONE_TABS。 */
const NAV_ITEMS: readonly { key: string; to: string; icon: LucideIcon; labelKey: NavLabelKey }[] = [
  { key: 'chat', to: UI_ROUTES.chat, icon: MessageCircle, labelKey: 'shell.nav.chat' },
  { key: 'contacts', to: UI_ROUTES.contacts, icon: Users, labelKey: 'shell.nav.contacts' },
  { key: 'ai', to: UI_ROUTES.ai, icon: Sparkles, labelKey: 'shell.nav.ai' },
  { key: 'files', to: UI_ROUTES.files, icon: Folder, labelKey: 'shell.nav.files' },
  { key: 'meeting', to: UI_ROUTES.meeting, icon: Video, labelKey: 'shell.nav.meeting' },
  { key: 'bots', to: UI_ROUTES.bots, icon: Bot, labelKey: 'shell.nav.bots' },
  { key: 'miniapps', to: UI_ROUTES.miniapps, icon: LayoutGrid, labelKey: 'shell.nav.miniapps' },
  { key: 'settings', to: UI_ROUTES.settings, icon: Settings, labelKey: 'shell.nav.settings' },
]

/** 手机标签栏只放这四个（HIG：标签栏最多五个，多了改为「更多」）。 */
const PHONE_TABS: ReadonlySet<string> = new Set(['chat', 'contacts', 'ai', 'settings'])

export interface UiBootFallbackProps {
  /** 画不画左侧列表栏的骨架。按页面的真实结构给，不随断点变（窄屏由 CSS 藏起来）。 */
  withList?: boolean
  /** 内容栏画成聊天（气泡 + 输入栏）还是普通页面（一张卡片） */
  kind?: 'chat' | 'generic'
  /** 普通页面骨架顶上的页面标题（真文字）。首帧里有文字，读者一眼知道这是哪一页 */
  title?: string
  /**
   * 直接给内容栏的真实内容。适合「加载前后长得很像」的页面——比如没选会话的聊天页，
   * 加载前后的内容栏都是那句空态提示，那就没必要先画灰块再换字。
   */
  content?: ReactNode
  /** 列表栏骨架的大标题（平板 / 手机上列表栏是整页，真列表有一行大标题） */
  listTitle?: string
  /**
   * 带列表栏的页面此刻选没选会话。决定窄屏下骨架是「整页列表」还是「会话窗口」——
   * 和真壳的断点规则一一对应（桌面三栏；平板二选一；手机二选一 + 标签栏）。
   */
  mode?: 'list' | 'conversation'
  /** 选了会话时的会话类型：骨架顶栏里先把「好友 / 群聊」这行真文字画出来 */
  conversationType?: 'friend' | 'group'
}

const RAIL_SLOTS = ['chat', 'contacts', 'ai', 'files', 'meeting', 'bots', 'miniapps', 'settings'] as const
const LIST_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const
const BUBBLES = [
  { side: 'other', wide: true },
  { side: 'other', wide: false },
  { side: 'own', wide: false },
  { side: 'other', wide: false },
  { side: 'own', wide: true },
] as const

/**
 * 等会话确认时的骨架。这段标记会随 HTML 一起下发（服务端就渲染它），所以断点相关的
 * 差异全部交给 CSS 媒体查询，JS 这边只按页面结构决定画哪几块——水合时标记必须和
 * 服务端一字不差。形状、玻璃、圆角都和真壳一致，换成真壳时不跳版。
 */
export function UiBootFallback({
  withList = false,
  kind = 'generic',
  mode = 'list',
  conversationType,
  title,
  content,
  listTitle,
}: UiBootFallbackProps = {}) {
  const { t } = useI18n()
  const rows = (keyPrefix: string) =>
    LIST_ROWS.map((row, index) => (
      <div key={`${keyPrefix}-${row}`} className="hig-boot-row">
        <span className="hig-boot-avatar" />
        <span className="hig-boot-lines">
          <span className="hig-boot-line" style={{ width: `${54 + ((index * 29) % 30)}%` }} />
          <span className="hig-boot-line hig-boot-line--short" />
        </span>
      </div>
    ))
  return (
    <div className="hig-window hig-boot" data-ui-boot="pending" data-boot-mode={mode} role="status" aria-busy="true" aria-label={t('shell.list.loading')}>
      <LiquidGlass as="nav" className="hig-sidebar-rail hig-boot-rail" aria-hidden="true">
        {RAIL_SLOTS.map((slot) => (
          <span key={slot} className="hig-boot-tile" />
        ))}
        <span style={{ flex: 1 }} />
        <span className="hig-boot-avatar" />
      </LiquidGlass>
      {/* 会话列表的骨架有两份摆法：桌面是玻璃侧栏，平板 / 手机（没选会话时）是整页。留哪份由 CSS 按断点挑 */}
      {withList ? (
        <div className="hig-sidebar hig-glass hig-boot-sidebar" aria-hidden="true">
          <span className="hig-boot-search" />
          {rows('sidebar')}
        </div>
      ) : null}
      <main className="hig-pane" data-testid="ui-content-column">
        {withList ? (
          <div className="hig-boot-pane-list" aria-hidden="true">
            {listTitle ? <span className="hig-boot-list-title">{listTitle}</span> : null}
            <span className="hig-boot-search" />
            {rows('pane')}
          </div>
        ) : null}
        <div className="hig-boot-pane-main">
          {content}
          {content ? null : (
            <>
              <div className="hig-boot-toolbar" aria-hidden="true">
                <span className="hig-boot-avatar" />
                <span className="hig-boot-lines">
                  {conversationType ? (
                    <Text variant="footnote" tone="secondary">
                      {t(conversationType === 'group' ? 'chat.window.group' : 'chat.window.friend')}
                    </Text>
                  ) : (
                    <span className="hig-boot-line" style={{ width: '22%' }} />
                  )}
                </span>
              </div>
              {kind === 'chat' ? (
                <>
                  <div className="hig-boot-body hig-boot-body--chat">
                    <div className="hig-boot-bubbles">
                      {BUBBLES.map((bubble) => (
                        <span
                          key={`${bubble.side}-${bubble.wide ? 'w' : 'n'}`}
                          className={`hig-boot-bubble${bubble.side === 'own' ? ' hig-boot-bubble--own' : ''}${bubble.wide ? ' hig-boot-bubble--wide' : ''}`}
                        />
                      ))}
                    </div>
                  </div>
                  <span className="hig-boot-composer" aria-hidden="true" />
                </>
              ) : (
                <div className="hig-boot-body">
                  <div className="hig-boot-card">
                    {title ? (
                      <Text as="h1" variant="title2">
                        {title}
                      </Text>
                    ) : null}
                    <span className="hig-boot-line" style={{ width: '30%' }} aria-hidden="true" />
                    <span className="hig-boot-line" style={{ width: '86%' }} aria-hidden="true" />
                    <span className="hig-boot-line" style={{ width: '72%' }} aria-hidden="true" />
                    <span className="hig-boot-line" style={{ width: '80%' }} aria-hidden="true" />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <div className="hig-glass hig-boot-tabbar" aria-hidden="true" />
    </div>
  )
}

/** 受保护页面的统一外壳：守卫 + 导航 + 可选列表栏 + 内容栏。 */
export function UiShell({
  list,
  children,
  skeletonList = false,
  bootKind = 'generic',
  bootTitle,
  bootContent,
  bootListTitle,
  bootMode = 'list',
  bootConversationType,
}: {
  list?: ReactNode
  children: ReactNode
  /** 等会话时骨架里画不画列表栏（见 UiBootFallback 的 withList） */
  skeletonList?: boolean
  /** 骨架怎么画（见 UiBootFallbackProps） */
  bootKind?: UiBootFallbackProps['kind']
  bootTitle?: string
  bootContent?: ReactNode
  bootListTitle?: string
  bootMode?: UiBootFallbackProps['mode']
  bootConversationType?: UiBootFallbackProps['conversationType']
}) {
  const fallback = (
    <UiBootFallback
      withList={skeletonList}
      kind={bootKind}
      mode={bootMode}
      conversationType={bootConversationType}
      title={bootTitle}
      content={bootContent}
      listTitle={bootListTitle}
    />
  )
  return <UiProtected fallback={fallback}>{<ShellFrame list={list}>{children}</ShellFrame>}</UiProtected>
}

/** 只要守卫不要壳的页面用这个。 */
export function UiProtected({ children, fallback = <UiBootFallback /> }: { children: ReactNode; fallback?: ReactNode }) {
  const { t } = useI18n()
  return (
    <ProtectedRoute
      unauthenticatedRoute={UI_ROUTES.auth.login}
      fallback={fallback}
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
  // /app/chat/f-xxx 也算选中「消息」：按前缀匹配，但 /app 本身不算。
  const activeKey = NAV_ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.key ?? 'chat'

  if (fold === 'phone') {
    return (
      <div className="hig-window">
        <main className="hig-pane" data-testid="ui-content-column">
          {children}
        </main>
        <TabBar
          tabs={NAV_ITEMS.filter((item) => PHONE_TABS.has(item.key)).map((item) => ({ value: item.key, label: t(item.labelKey), icon: item.icon }))}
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
          { id: 'logout', label: t('shell.logoutConfirm.confirm'), icon: <LogOut {...iconProps(17)} />, destructive: true, separatorBefore: true },
        ]}
        onSelect={(id) => {
          if (id === 'profile') router.push(UI_ROUTES.profile)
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
