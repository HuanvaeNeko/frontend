import { ROUTES, chatPath } from '@/lib/routes'

/**
 * HIG 界面的路由表。
 *
 * `/app/*` 现在整棵树都是 HIG（原 `/ui` 预览版转正），所以这里只是 `lib/routes.ts`
 * 里正式路由的别名：HIG 代码内部继续用这个名字互相跳转，URL 的唯一事实来源仍是
 * `ROUTES`。预览时代的 `/app/*` 由 `routes/ui.$.tsx` 永久重定向到对应的 `/app/*`。
 */
export const UI_ROUTES = {
  root: ROUTES.webAppRoot,
  chat: ROUTES.app.chat,
  contacts: ROUTES.app.contacts,
  settings: ROUTES.app.settings,
  profile: ROUTES.app.profile,
  ai: ROUTES.app.aiChat,
  files: ROUTES.app.files,
  meeting: ROUTES.app.meeting,
  bots: ROUTES.app.bots,
  miniapps: ROUTES.app.miniapps,
  videoMeeting: ROUTES.app.videoMeeting,
  oauthAuthorize: ROUTES.app.oauthAuthorize,
  auth: {
    login: ROUTES.auth.login,
    register: ROUTES.auth.register,
  },
} as const

export const uiChatPath = chatPath

/**
 * 进 `/app` 时允许恢复为落点的路径前缀，和 `app-index.tsx` 的白名单一致。
 * 只有这几个主页面记「上次访问路径」：资料页、授权页、会议页这类从通知或外链进来的页面，
 * 不该在下次打开 `/app` 时又被翻出来。
 */
export const UI_RESTORE_PREFIXES: readonly string[] = [UI_ROUTES.chat, UI_ROUTES.contacts, UI_ROUTES.settings]

/** 设置页默认落在「外观」。 */
export const UI_DEFAULT_SETTINGS_SECTION = 'appearance' as const

export function uiSettingsPath(section: string): string {
  return `${UI_ROUTES.settings}/${section}`
}
