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

  // ── 应用本体：/app/* 全部是 HIG / Liquid Glass 界面 ──
  // 整棵树套在 UiRoot 下：主题根（.hig）、壁纸、通知、音效、弹层挂载点只挂一次。
  // 登录守卫在各页面自己的 UiShell / UiProtected 里（登录、注册、会议访客大厅不设防）。
  // 见 src/features/hig/。
  layout('routes/ui.tsx', [
    route('app/login', 'routes/ui.login.tsx'),
    route('app/register', 'routes/ui.register.tsx'),
    // /app/chat 和 /app/chat/:conversationId 落在同一个模块：父路由不渲染 Outlet，子路由永远挂不上
    route('app/chat/:conversationId?', 'routes/ui.chat.tsx'),
    route('app/contacts', 'routes/ui.contacts.tsx'),
    // 联系人详情：好友资料 / 群管理（与 app/contacts 同级，不在它下面——父路由不渲染 Outlet）
    route('app/contacts/friends/:userId', 'routes/ui.contacts.friend.tsx'),
    route('app/contacts/groups/:groupId', 'routes/ui.contacts.group.tsx'),
    route('app/settings', 'routes/ui.settings.tsx', [route(':section', 'routes/ui.settings.$section.tsx')]),
    route('app/profile', 'routes/ui.profile.tsx'),
    route('app/ai-chat', 'routes/ui.ai.tsx'),
    route('app/files', 'routes/ui.files.tsx'),
    route('app/meeting', 'routes/ui.meeting.tsx'),
    route('app/bots', 'routes/ui.bots.tsx'),
    route('app/miniapps', 'routes/ui.miniapps.tsx'),
    route('app/oauth/authorize', 'routes/ui.oauth.authorize.tsx'),
    // 会议页不在登录守卫后面：后端「加入房间」无需登录，访客拿着会议链接可以直接进（先填显示名称）
    route('app/video-meeting', 'routes/ui.video-meeting.tsx'),
  ]),
  // 旧 URL 重定向（spec §3）。同一模块注册五次必须各给 id（同 passthrough 的理由）
  route('app/friends', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-friends' }),
  route('app/groups', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-groups' }),
  route('app/webrtc', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-webrtc' }),
  route('app/devices', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-devices' }),
  route('app/group-chat', 'routes/shell/legacy-redirect.tsx', { id: 'legacy-group-chat' }),

  // ── 预览时代的 /app/*：永久重定向到对应的 /app/*（同一个模块注册两次，各给 id）──
  route('ui', 'routes/ui.$.tsx', { id: 'ui-legacy-root' }),
  route('ui/*', 'routes/ui.$.tsx'),
] satisfies RouteConfig
