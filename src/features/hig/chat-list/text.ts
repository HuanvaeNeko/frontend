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
    // 详情页（好友资料 / 群管理）
    back: '返回',
    more: '更多',
    delete: '删除',
    groupName: '群名称',
    changeAvatar: '更换群头像',
    invitePlaceholder: 'user1, user2, user3',
    loadingRequests: '正在加载申请…',
    group: {
      manage: '群管理',
      edit: '编辑',
      mute: '禁言',
      unmute: '解除禁言',
      setAdmin: '设为管理员',
      removeAdmin: '取消管理员',
      transferOwner: '转让群主',
      removeMember: '移出群聊',
      pin: '置顶',
      unpin: '取消置顶',
      more: '更多',
      rename: '修改群名称',
      editDescription: '修改群简介',
      refreshing: '刷新中…',
    },
  },
  'en-US': {
    newLabel: 'New',
    joinGroup: 'Join Group',
    segmentsLabel: 'Contact sections',
    segments: { friends: 'Friends', groups: 'Groups', requests: 'Requests' },
    blocked: 'Blocked',
    listEmptyHint: 'Conversations with friends and groups will appear here.',
    retry: 'Retry',
    back: 'Back',
    more: 'More',
    delete: 'Delete',
    groupName: 'Group name',
    changeAvatar: 'Change group avatar',
    invitePlaceholder: 'user1, user2, user3',
    loadingRequests: 'Loading requests…',
    group: {
      manage: 'Group Management',
      edit: 'Edit',
      mute: 'Mute',
      unmute: 'Unmute',
      setAdmin: 'Make admin',
      removeAdmin: 'Remove admin',
      transferOwner: 'Transfer owner',
      removeMember: 'Remove from group',
      pin: 'Pin',
      unpin: 'Unpin',
      more: 'More',
      rename: 'Rename group',
      editDescription: 'Edit description',
      refreshing: 'Refreshing…',
    },
  },
} as const

/** 两种语言共用同一组 key；返回值类型取两侧的并集（字面量），当作 string 用没问题 */
export type ChatListText = (typeof TEXT)[keyof typeof TEXT]

export function useText(): ChatListText {
  const { locale } = useI18n()
  return TEXT[locale] ?? TEXT['zh-CN']
}
