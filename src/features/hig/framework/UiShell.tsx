import { Bot, Ellipsis, Folder, LayoutGrid, LogOut, MessageCircle, Monitor, Moon, Settings, Sparkles, Sun, User, Users, Video, type LucideIcon } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useChatStore } from '@/features/chat/store/chatStore'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter, usePathname } from '@/lib/navigation'
import { useShellFold } from '@/components/shell/useShellFold'
import { useWSStore } from '@/store/wsStore'
import { Alert, Badge, Button, Dot, Glyph, IconButton, LiquidGlass, Menu, TabBar, Text, iconProps, type MenuItem } from '../design'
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

/**
 * 手机上有标签栏时内容区底部要留的高度：标签栏 62px + 离屏底 10px + 呼吸 12px。
 * 外壳把它写在 `--hig-tabbar-inset`，浮在内容上的输入栏按它让位；会话页里标签栏收起，写成 0。
 */
export const UI_TABBAR_INSET = '84px'

type NavBadgeKey = 'chat' | 'contacts'
const NAV_BADGE_TEST_IDS: Record<NavBadgeKey, string> = { chat: 'badge-chat', contacts: 'badge-contacts' }

/** 导航角标：消息 = 全部未读数，联系人 = 待处理的好友申请数（群邀请没有现成的选择器，先不计）。 */
function useNavBadges(): Record<NavBadgeKey, number> {
  const totalUnread = useChatStore((s) => s.totalUnreadCount)
  const pendingRequests = useFriendsStore((s) => s.pendingRequests)
  return { chat: totalUnread, contacts: pendingRequests.length }
}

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
   * 带列表栏的页面此刻选没选会话。决定手机下骨架是「整页列表 + 标签栏」还是「会话窗口」——
   * 和真壳的断点规则一一对应（≥768 导航 + 列表栏 + 内容；<768 列表 | 会话 + 标签栏）。
   */
  mode?: 'list' | 'conversation'
  /** 选了会话时的会话类型：骨架顶栏里先把「好友 / 群聊」这行真文字画出来 */
  conversationType?: 'friend' | 'group'
}

const RAIL_SLOTS = ['chat', 'contacts', 'ai', 'files', 'meeting', 'bots', 'miniapps', 'settings'] as const
const BOOT_TAB_SLOTS = ['chat', 'contacts', 'ai', 'settings'] as const
const LIST_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const
// 两条「对方 · 窄」是一样的形状，所以 key 要带上序号。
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
      {/* 会话列表的骨架有两份摆法：≥768 是玻璃侧栏，手机（没选会话时）是整页。留哪份由 CSS 按断点挑 */}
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
                      {BUBBLES.map((bubble, index) => (
                        <span
                          key={`${index}-${bubble.side}-${bubble.wide ? 'w' : 'n'}`}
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
      {/* 手机标签栏的骨架：四枚 tab（图标 + 文字两块）+ 分隔线 + 「更多」圆钮；只在 <768 且没选会话时显示（CSS 挑） */}
      <div className="hig-glass hig-boot-tabbar" aria-hidden="true">
        {BOOT_TAB_SLOTS.map((slot) => (
          <span key={slot} className="hig-boot-tab">
            <span className="hig-boot-tab-icon" />
            <span className="hig-boot-tab-label" />
          </span>
        ))}
        <span className="hig-boot-tabbar-separator" />
        <span className="hig-boot-tab-more" />
      </div>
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
 * - 平板（768–1023）：同桌面，三栏并排，列表栏窄一点。
 * - 手机（<768）：内容面板铺满，底部一块悬浮玻璃标签栏（右端「更多」放头像菜单里的那几样）；
 *   进了会话标签栏收起，输入栏贴着底部（`--hig-tabbar-inset` 同步归零）。
 */
function ShellFrame({ list, children }: { list?: ReactNode; children: ReactNode }) {
  useUiBootstrap()
  const { t } = useI18n()
  const text = useUiText()
  const pathname = usePathname()
  const router = useRouter()
  const fold = useShellFold()
  const badges = useNavBadges()
  // /app/chat/f-xxx 也算选中「消息」：按前缀匹配，但 /app 本身不算。
  const activeKey = NAV_ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.key ?? 'chat'

  if (fold === 'phone') {
    // 会话页里标签栏收起（现网 AppShell 同样）：输入栏要贴着底部，内容区的底部留白随之归零
    const inConversation = pathname.startsWith(`${UI_ROUTES.chat}/`)
    const style = { '--hig-tabbar-inset': inConversation ? '0px' : UI_TABBAR_INSET } as CSSProperties
    return (
      <div className="hig-window" style={style} data-tabbar={inConversation ? 'hidden' : undefined}>
        <main className="hig-pane" data-testid="ui-content-column">
          {children}
        </main>
        {inConversation ? null : (
          <TabBar
            data-testid="ui-tabbar"
            tabs={NAV_ITEMS.filter((item) => PHONE_TABS.has(item.key)).map((item) => ({
              value: item.key,
              label: t(item.labelKey),
              icon: item.icon,
              badge: badges[item.key as NavBadgeKey],
              badgeTestId: NAV_BADGE_TEST_IDS[item.key as NavBadgeKey],
            }))}
            value={activeKey}
            onChange={(key) => {
              const item = NAV_ITEMS.find((candidate) => candidate.key === key)
              if (item) router.push(item.to)
            }}
            trailing={<PhoneMoreMenu />}
          />
        )}
      </div>
    )
  }

  return (
    <div className="hig-window">
      <LiquidGlass as="nav" className="hig-sidebar-rail" lens aria-label={text.navLabel} data-testid="ui-rail">
        {NAV_ITEMS.map((item) => {
          const active = item.key === activeKey
          const label = t(item.labelKey)
          const badge = badges[item.key as NavBadgeKey] ?? 0
          return (
            // 真链接而不是 button：能右键新标签打开、能被读屏软件当导航念出来（原 Sidebar 同样是 Link）
            <Link
              key={item.key}
              to={item.to}
              className="hig-sidebar-rail-item"
              data-selected={active ? 'true' : undefined}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              title={label}
            >
              <item.icon {...iconProps(24, active)} />
              {badge > 0 ? (
                <span className="hig-sidebar-rail-badge" data-testid={NAV_BADGE_TEST_IDS[item.key as NavBadgeKey]}>
                  <Badge count={badge} />
                </span>
              ) : null}
            </Link>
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

type Theme = 'light' | 'dark' | 'auto'
const THEME_OPTIONS: readonly { value: Theme; labelKey: 'shell.theme.light' | 'shell.theme.dark' | 'shell.theme.auto'; icon: LucideIcon }[] = [
  { value: 'light', labelKey: 'shell.theme.light', icon: Sun },
  { value: 'dark', labelKey: 'shell.theme.dark', icon: Moon },
  { value: 'auto', labelKey: 'shell.theme.auto', icon: Monitor },
]
const THEME_ITEM_PREFIX = 'theme:'

/** 主题三选一（浅色 / 深色 / 跟随系统），当前项右侧打勾。头像菜单和标签栏「更多」共用。 */
function useThemeMenu() {
  const { t } = useI18n()
  const theme = useSettingsStore((s) => s.theme)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const items: MenuItem[] = THEME_OPTIONS.map((option) => ({
    id: `${THEME_ITEM_PREFIX}${option.value}`,
    label: t(option.labelKey),
    icon: <option.icon {...iconProps(17)} />,
    shortcut: theme === option.value ? '✓' : undefined,
  }))
  const select = (id: string) => {
    if (!id.startsWith(THEME_ITEM_PREFIX)) return
    setSetting('theme', id.slice(THEME_ITEM_PREFIX.length) as Theme)
  }
  return { items, select }
}

/** 「退出登录」的两步确认。头像菜单（桌面 / 平板）和标签栏「更多」（手机）共用。 */
function useLogoutConfirm() {
  const { t } = useI18n()
  const logout = useAuthStore((s) => s.logout)
  const [open, setOpen] = useState(false)
  const alert = (
    <Alert
      open={open}
      onClose={() => setOpen(false)}
      title={t('shell.logoutConfirm.title')}
      message={t('shell.logoutConfirm.description')}
      actions={[
        { label: t('shell.logoutConfirm.cancel'), style: 'cancel' },
        { label: t('shell.logoutConfirm.confirm'), onClick: () => void logout() },
      ]}
    />
  )
  return { request: () => setOpen(true), alert }
}

/** 导航轨底部的头像按钮 + 菜单：个人资料、主题、退出登录。连上 WebSocket 时头像角上有在线点。 */
function UserMenu() {
  const { t } = useI18n()
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const profile = useProfileStore((s) => s.profile)
  const connected = useWSStore((s) => s.connected)
  const themeMenu = useThemeMenu()
  const { request: requestLogout, alert } = useLogoutConfirm()
  const name = profile?.user_nickname ?? user?.nickname ?? ''
  const avatar = profile?.user_avatar_url ?? user?.avatar_url

  return (
    <>
      <Menu
        align="start"
        className="hig-user-menu"
        items={[
          { id: 'profile', label: t('shell.nav.profile'), icon: <User {...iconProps(17)} /> },
          ...themeMenu.items.map((item, index) => ({ ...item, separatorBefore: index === 0 })),
          { id: 'logout', label: t('shell.logoutConfirm.confirm'), icon: <LogOut {...iconProps(17)} />, destructive: true, separatorBefore: true },
        ]}
        onSelect={(id) => {
          if (id === 'profile') router.push(UI_ROUTES.profile)
          else if (id === 'logout') requestLogout()
          else themeMenu.select(id)
        }}
      >
        {({ toggle, triggerProps }) => (
          <IconButton
            label={t('shell.nav.profile')}
            {...triggerProps}
            onClick={toggle}
            data-connected={connected ? 'true' : undefined}
            style={{ width: 42, height: 42, position: 'relative' }}
          >
            <UserAvatar name={name} src={avatar} size={30} />
            {connected ? (
              <span className="hig-user-presence" data-testid="ui-presence">
                <Dot />
              </span>
            ) : null}
          </IconButton>
        )}
      </Menu>
      {alert}
    </>
  )
}

/** 「更多」菜单里放不进标签栏的工具入口（文件 / 会议 / 机器人 / 小程序），顺序同导航轨。 */
const PHONE_MORE_TOOLS = NAV_ITEMS.filter((item) => !PHONE_TABS.has(item.key) && item.key !== 'settings')

/** 手机标签栏右端的「更多」：标签栏放不下的工具页、个人资料、主题、退出登录（确认框和头像菜单共用）。 */
function PhoneMoreMenu() {
  const { t } = useI18n()
  const router = useRouter()
  const themeMenu = useThemeMenu()
  const { request: requestLogout, alert } = useLogoutConfirm()
  return (
    <>
      <Menu
        align="end"
        className="hig-tabbar-more"
        items={[
          ...PHONE_MORE_TOOLS.map((item) => ({ id: item.key, label: t(item.labelKey), icon: <item.icon {...iconProps(17)} /> })),
          { id: 'profile', label: t('shell.nav.profile'), icon: <User {...iconProps(17)} /> },
          ...themeMenu.items.map((item, index) => ({ ...item, separatorBefore: index === 0 })),
          { id: 'logout', label: t('shell.logoutConfirm.confirm'), icon: <LogOut {...iconProps(17)} />, destructive: true, separatorBefore: true },
        ]}
        onSelect={(id) => {
          const tool = PHONE_MORE_TOOLS.find((item) => item.key === id)
          if (tool) router.push(tool.to)
          else if (id === 'profile') router.push(UI_ROUTES.profile)
          else if (id === 'logout') requestLogout()
          else themeMenu.select(id)
        }}
      >
        {({ toggle, triggerProps }) => (
          <IconButton label={t('shell.nav.more')} data-testid="ui-tabbar-more" {...triggerProps} onClick={toggle}>
            <Glyph icon={Ellipsis} size={24} />
          </IconButton>
        )}
      </Menu>
      {alert}
    </>
  )
}
