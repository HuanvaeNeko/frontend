import { useI18n } from '@/i18n/I18nProvider'
import type { AppLocale } from '@/i18n/messages'

/**
 * 产品窗口里展示的假数据：会话列表、聊天消息、会议成员、AI 回答、多端同步。
 *
 * 这是落地页上唯一不走 messages.ts 的可见文案——它们是「产品截图」的一部分，不是界面文案，
 * 所以单独放在这里按语言给两套，由 useI18n().locale 决定用哪套。
 */

export type ChatMessage =
  | { id: string; kind: 'system'; text: string }
  | { id: string; kind: 'text'; own?: boolean; author: string; text: string; mention?: string }
  | { id: string; kind: 'code'; author: string; text: string; code: string; language: string }
  | { id: string; kind: 'quote'; own?: boolean; author: string; quote: { author: string; text: string }; text: string; mention?: string }
  | { id: string; kind: 'file'; author: string; file: { name: string; size: string } }

export interface ConversationRow {
  id: string
  name: string
  preview: string
  time: string
  unread?: number
  group?: boolean
  ai?: boolean
}

export interface MeetingParticipant {
  name: string
  speaking: boolean
  muted: boolean
}

export interface ShowcaseContent {
  listTitle: string
  searchPlaceholder: string
  me: string
  conversations: ConversationRow[]
  chatHeader: { name: string; status: string }
  chat: ChatMessage[]
  composerPlaceholder: string
  meeting: {
    title: string
    participants: MeetingParticipant[]
    duration: string
    labels: { mic: string; camera: string; share: string; end: string }
  }
  ai: {
    header: string
    status: string
    question: string
    lines: string[]
    composerPlaceholder: string
  }
  sync: {
    status: string
    messages: Array<{ id: string; own?: boolean; text: string }>
    phoneTime: string
  }
}

const zhCN: ShowcaseContent = {
  listTitle: '消息',
  searchPlaceholder: '搜索',
  me: '我',
  conversations: [
    { id: 'group', name: '产品讨论组', preview: '林小满：晚上一起看发布会？', time: '14:02', unread: 2, group: true },
    { id: 'lin', name: '林小满', preview: '好，下午合并', time: '13:48' },
    { id: 'ai', name: 'AI 助手', preview: '已经帮你整理好会议要点', time: '12:30', ai: true },
    { id: 'chen', name: '陈远', preview: '文件我看过了', time: '昨天' },
  ],
  chatHeader: { name: '产品讨论组', status: '4 位成员' },
  chat: [
    { id: 'm1', kind: 'system', text: '林小满 邀请 陈远 加入群聊' },
    { id: 'm2', kind: 'text', author: '林小满', text: '晚上一起看发布会？链接我放群里了' },
    {
      id: 'm3',
      kind: 'code',
      author: '陈远',
      text: '来，播放按钮顺手改成这样：',
      code: 'player.play({ autoplay: true })',
      language: 'ts',
    },
    {
      id: 'm4',
      kind: 'quote',
      own: true,
      author: '我',
      quote: { author: '林小满', text: '晚上一起看发布会？' },
      text: '收到，@陈远 记得录屏',
      mention: '陈远',
    },
    { id: 'm5', kind: 'file', author: '林小满', file: { name: '发布会-议程.pdf', size: '1.2 MB' } },
    { id: 'm6', kind: 'text', own: true, author: '我', text: '好，我先把会议室开好' },
  ],
  composerPlaceholder: '输入消息',
  meeting: {
    title: '产品讨论组 · 视频会议',
    participants: [
      { name: '林小满', speaking: true, muted: false },
      { name: '陈远', speaking: false, muted: true },
      { name: '周宁', speaking: false, muted: false },
      { name: '我', speaking: false, muted: false },
    ],
    duration: '12:34',
    labels: { mic: '麦克风', camera: '摄像头', share: '共享屏幕', end: '挂断' },
  },
  ai: {
    header: 'AI 助手',
    status: '在线',
    question: '帮我把刚才的会议要点整理成三条',
    lines: ['首页本周五封版，下周一灰度放量', '视频会议回放默认保留 30 天', 'AI 助手下个版本支持导出 Markdown'],
    composerPlaceholder: '问 AI 助手…',
  },
  sync: {
    status: '已同步到 3 台设备',
    messages: [
      { id: 's1', text: '晚上一起看发布会？' },
      { id: 's2', own: true, text: '好，我先把会议室开好' },
    ],
    phoneTime: '21:41',
  },
}

const enUS: ShowcaseContent = {
  listTitle: 'Messages',
  searchPlaceholder: 'Search',
  me: 'Me',
  conversations: [
    { id: 'group', name: 'Product Squad', preview: 'Mira: Watch the keynote tonight?', time: '2:02 PM', unread: 2, group: true },
    { id: 'lin', name: 'Mira Lin', preview: 'Sure, merging this afternoon', time: '1:48 PM' },
    { id: 'ai', name: 'AI Assistant', preview: 'Your meeting notes are ready', time: '12:30 PM', ai: true },
    { id: 'chen', name: 'Ethan Chen', preview: 'Reviewed the file, looks good', time: 'Yesterday' },
  ],
  chatHeader: { name: 'Product Squad', status: '4 members' },
  chat: [
    { id: 'm1', kind: 'system', text: 'Mira Lin invited Ethan Chen to the group' },
    { id: 'm2', kind: 'text', author: 'Mira', text: 'Watching the keynote tonight? Link is in the group' },
    {
      id: 'm3',
      kind: 'code',
      author: 'Ethan',
      text: 'Count me in. Tweaked the play button like this:',
      code: 'player.play({ autoplay: true })',
      language: 'ts',
    },
    {
      id: 'm4',
      kind: 'quote',
      own: true,
      author: 'Me',
      quote: { author: 'Mira', text: 'Watching the keynote tonight?' },
      text: 'Got it, @Ethan please record the screen',
      mention: 'Ethan',
    },
    { id: 'm5', kind: 'file', author: 'Mira', file: { name: 'keynote-agenda.pdf', size: '1.2 MB' } },
    { id: 'm6', kind: 'text', own: true, author: 'Me', text: 'Great, I will open the meeting room' },
  ],
  composerPlaceholder: 'Message',
  meeting: {
    title: 'Product Squad · Video call',
    participants: [
      { name: 'Mira', speaking: true, muted: false },
      { name: 'Ethan', speaking: false, muted: true },
      { name: 'Noah', speaking: false, muted: false },
      { name: 'Me', speaking: false, muted: false },
    ],
    duration: '12:34',
    labels: { mic: 'Microphone', camera: 'Camera', share: 'Share screen', end: 'End call' },
  },
  ai: {
    header: 'AI Assistant',
    status: 'Online',
    question: 'Summarize the meeting into three takeaways',
    lines: ['Landing ships Friday, rollout starts Monday', 'Meeting recordings are kept for 30 days', 'Markdown export lands in the next release'],
    composerPlaceholder: 'Ask the AI assistant…',
  },
  sync: {
    status: 'Synced to 3 devices',
    messages: [
      { id: 's1', text: 'Watching the keynote tonight?' },
      { id: 's2', own: true, text: 'Great, I will open the meeting room' },
    ],
    phoneTime: '9:41',
  },
}

const content: Record<AppLocale, ShowcaseContent> = { 'zh-CN': zhCN, 'en-US': enUS }

/** 按当前界面语言拿一套窗口内容；未知语言退回中文。 */
export function useShowcaseContent(): ShowcaseContent {
  const { locale } = useI18n()
  return content[locale] ?? zhCN
}
