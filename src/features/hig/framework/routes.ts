/**
 * `/ui` 预览版的路由表。
 *
 * 和 `lib/routes.ts` 里的正式路由一一对应，只是前缀换成了 `/ui`。
 * 两套并存是为了让预览版和现网互不干扰：预览版里所有的跳转都必须走这里，
 * 不能混进 `/app/...`，否则点一下就掉回旧界面，看不出预览版的全貌。
 */
export const UI_ROUTES = {
  root: '/ui',
  chat: '/ui/chat',
  contacts: '/ui/contacts',
  settings: '/ui/settings',
  profile: '/ui/profile',
  ai: '/ui/ai',
  auth: {
    login: '/ui/login',
    register: '/ui/register',
  },
} as const

export function uiChatPath(conversationId: string): string {
  return `${UI_ROUTES.chat}/${conversationId}`
}

/** 设置页默认落在「外观」。 */
export const UI_DEFAULT_SETTINGS_SECTION = 'appearance' as const

export function uiSettingsPath(section: string): string {
  return `${UI_ROUTES.settings}/${section}`
}
