import { type RouteConfig, index, layout, route } from '@react-router/dev/routes'

export default [
  // ── BFF 资源路由（只有 loader/action，没有组件） ──
  // 具体路径排在 `api/*` 之前。RR 的路由排序本身也让静态段优先于 splat，
  // 但显式排序让下一个读这个文件的人不必去查 RR 的排序规则。
  route('api/auth/login', 'routes/api.auth.login.ts'),
  // 注册必须独立一条：它是**未登录**用户发起的，落进 `api/*` 会被要求会话 cookie
  route('api/auth/register', 'routes/api.auth.register.ts'),
  route('api/auth/logout', 'routes/api.auth.logout.ts'),
  route('api/session', 'routes/api.session.ts'),
  // 视频会议「加入房间」无需登录（后端唯一一个），访客拿着会议链接进来不能被 api/* 的会话校验挡掉
  route('api/webrtc/rooms/:roomId/join', 'routes/api.webrtc.join.ts'),
  // 最新版本信息是公开数据：下载页未登录就要用，落进 `api/*` 会被会话校验挡掉
  route('api/releases/latest', 'routes/api/releases.latest.ts'),
  route('api/*', 'routes/api.$.ts'),
  // 四条透传前缀指向同一个模块，必须各给一个 id：RR 用 (file, id) 唯一标识路由，
  // 同一文件注册多次不给 id 会报重复定义。
  route('avatars/*', 'routes/passthrough.$.ts', { id: 'passthrough-avatars' }),
  route('user-file/*', 'routes/passthrough.$.ts', { id: 'passthrough-user-file' }),
  route('friends-file/*', 'routes/passthrough.$.ts', { id: 'passthrough-friends-file' }),
  // 群文件（图片/视频/文件）的预签名地址是 group-file/…（backend-docs storage 群文件预签名）。
  // 漏了这一条，群聊里的图片、视频、文件在网页端全部 404。
  route('group-file/*', 'routes/passthrough.$.ts', { id: 'passthrough-group-file' }),
  route('apps/*', 'routes/passthrough.$.ts', { id: 'passthrough-apps' }),

  index('routes/home.tsx'),
  route('downloads', 'routes/downloads.tsx'),
  route('~offline', 'routes/offline.tsx'),

  route('app', 'routes/app-index.tsx'),

  layout('routes/auth-layout.tsx', [
    route('app/login', 'routes/login.tsx'),
    route('app/register', 'routes/register.tsx'),
  ]),

  layout('routes/protected-layout.tsx', [
    layout('routes/app-shell.tsx', [
      route('app/chat', 'routes/shell/chat.tsx', [route(':conversationId', 'routes/shell/chat.$conversationId.tsx')]),
      route('app/contacts', 'routes/shell/contacts.tsx', [
        route('friends/:userId', 'routes/shell/contacts.friends.$userId.tsx'),
        route('groups/:groupId', 'routes/shell/contacts.groups.$groupId.tsx'),
      ]),
      route('app/settings', 'routes/shell/settings.tsx', [route(':section', 'routes/shell/settings.$section.tsx')]),
      route('app/profile', 'routes/shell/profile.tsx'),
      route('app/files', 'routes/shell/files.tsx'),
      route('app/meeting', 'routes/shell/meeting.tsx'),
      route('app/bots', 'routes/shell/bots.tsx'),
      route('app/miniapps', 'routes/shell/miniapps.tsx'),
      route('app/ai-chat', 'routes/shell/ai-chat.tsx'),
    ]),
    route('app/oauth/authorize', 'routes/oauth-authorize.tsx'),
  ]),
  // 会议页不在登录守卫后面：后端「加入房间」无需登录，访客拿着会议链接可以直接进（先填显示名称）
  route('app/video-meeting', 'routes/video-meeting.tsx'),
  // 旧 URL 重定向（spec §3）。同一模块注册五次必须各给 id（同 passthrough 的理由）
  route('app/friends', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-friends' }),
  route('app/groups', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-groups' }),
  route('app/webrtc', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-webrtc' }),
  route('app/devices', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-devices' }),
  route('app/group-chat', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-group-chat' }),

  // ── HIG / Liquid Glass 预览版（/ui/*）──
  // 和 /app/* 并存、互不干扰：同一套 store 和接口，只换界面。守卫在 UiShell 里，
  // 所以登录/注册页不套 layout，其余页面各自套。见 src/features/hig/。
  layout('routes/ui.tsx', [
    index('routes/ui.index.tsx'),
    route('ui/login', 'routes/ui.login.tsx'),
    route('ui/register', 'routes/ui.register.tsx'),
    route('ui/chat/:conversationId?', 'routes/ui.chat.tsx'),
    route('ui/contacts', 'routes/ui.contacts.tsx'),
    route('ui/settings', 'routes/ui.settings.tsx', [route(':section', 'routes/ui.settings.$section.tsx')]),
    route('ui/profile', 'routes/ui.profile.tsx'),
    route('ui/ai', 'routes/ui.ai.tsx'),
    // 预览版还没覆盖的路径给一个去处，而不是 404
    route('ui/*', 'routes/ui.$.tsx'),
  ]),
] satisfies RouteConfig
