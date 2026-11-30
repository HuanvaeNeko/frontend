import { useI18n } from '@/i18n/I18nProvider'

/**
 * 预览版聊天窗自己的文案。规则：
 * - 正式词表里**已经有**的（`chat.window.*`、`chat.card.*`、`layout.online` …）仍然走 `t()`；
 * - 词表里**没有**的（音视频通话、查看资料、附件菜单、群人数、重试 …）在这里就地双语，
 *   和 `framework/UiShell.tsx` 的 `UI_TEXT` 做法一致——避免为了一个预览页往正式词表里塞 key。
 */
const CHAT_WINDOW_TEXT = {
  'zh-CN': {
    call: '音视频通话',
    viewProfile: '查看资料',
    attach: '添加附件',
    attachImage: '图片',
    attachVideo: '视频',
    attachFile: '文件',
    removeAttachment: '移除',
    groupMemberCount: '群聊 · {n} 人',
    retry: '重试',
    sending: '发送中',
    sendFailed: '发送失败',
    loadingHint: '正在加载…',
    notConnected: '未连接，暂时不能发送',
    uploading: '上传中 {p}%',
    close: '关闭',
    openVideo: '打开视频',
    openImage: '查看原图',
    loadEarlier: '加载更早的消息',
    inputPlaceholder: '输入消息…',
    messageList: '聊天消息',
    back: '返回',
    voiceCall: '语音通话',
    videoCall: '视频通话',
    more: '更多',
    unread: '未读 {n} 条',
    play: '播放',
  },
  'en-US': {
    call: 'Audio & video call',
    viewProfile: 'View profile',
    attach: 'Add attachment',
    attachImage: 'Image',
    attachVideo: 'Video',
    attachFile: 'File',
    removeAttachment: 'Remove',
    groupMemberCount: 'Group · {n} members',
    retry: 'Retry',
    sending: 'Sending',
    sendFailed: 'Failed to send',
    loadingHint: 'Loading…',
    notConnected: 'Offline — cannot send yet',
    uploading: 'Uploading {p}%',
    close: 'Close',
    openVideo: 'Open video',
    openImage: 'View image',
    loadEarlier: 'Load earlier messages',
    inputPlaceholder: 'Type a message…',
    messageList: 'Chat messages',
    back: 'Back',
    voiceCall: 'Voice call',
    videoCall: 'Video call',
    more: 'More',
    unread: '{n} unread',
    play: 'Play',
  },
} as const

export type ChatWindowText = { [K in keyof (typeof CHAT_WINDOW_TEXT)['zh-CN']]: string }

/** `{n}` / `{p}` 这种简单占位符替换，与 I18nProvider 的插值规则保持一致。 */
function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match))
}

export function useChatWindowText(): ChatWindowText {
  const { locale } = useI18n()
  return CHAT_WINDOW_TEXT[locale] ?? CHAT_WINDOW_TEXT['zh-CN']
}

export { interpolate }
