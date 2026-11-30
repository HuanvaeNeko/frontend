import { useI18n } from '@/i18n/I18nProvider'

/**
 * 预览版专用的文案：i18n 词表里没有的 key 放这里（按 UiShell / UiNotCoveredPage 的 UI_TEXT 写法）。
 * 词表里已有的（shell.list.* / shell.contacts.* / chat.friendList.* / chat.groupList.*）仍然走 useI18n().t()。
 */
const TEXT = {
  'zh-CN': {
    newLabel: '新建',
    joinGroup: '加入群聊',
    segmentsLabel: '联系人分类',
    segments: { friends: '好友', groups: '群聊', requests: '申请' },
    blocked: '已拉黑',
    listEmptyHint: '和好友或群聊的对话会显示在这里。',
    retry: '重试',
  },
  'en-US': {
    newLabel: 'New',
    joinGroup: 'Join Group',
    segmentsLabel: 'Contact sections',
    segments: { friends: 'Friends', groups: 'Groups', requests: 'Requests' },
    blocked: 'Blocked',
    listEmptyHint: 'Conversations with friends and groups will appear here.',
    retry: 'Retry',
  },
} as const

/** 两种语言共用同一组 key；返回值类型取两侧的并集（字面量），当作 string 用没问题 */
export type ChatListText = (typeof TEXT)[keyof typeof TEXT]

export function useText(): ChatListText {
  const { locale } = useI18n()
  return TEXT[locale] ?? TEXT['zh-CN']
}
