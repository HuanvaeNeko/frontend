import type { ChatMessage } from './fileUtils'

/** 本地临时消息的 uuid 前缀：chatStore 没有每条消息的发送状态，用一张本地表按 uuid 记 */
export const TEMP_PREFIX = 'local-'

/** 发出后这么多分钟以内可以撤回（旧 ChatWindow.canRecallMessage 的窗口） */
export const RECALL_WINDOW_MINUTES = 2
const RECALL_WINDOW_MS = RECALL_WINDOW_MINUTES * 60 * 1000

/** 还没拿到服务端 uuid 的乐观消息：不能撤回，删除也不走接口 */
export function isLocalMessage(message: Pick<ChatMessage, 'message_uuid'>): boolean {
  return message.message_uuid.startsWith(TEMP_PREFIX)
}

/** 消息带着可下载 / 可预览的文件：图片 / 视频 / 文件，以及任何挂了 file_url 的消息（旧 MessageItem 的判定） */
export function hasFile(message: Pick<ChatMessage, 'file_url' | 'file_uuid'>): boolean {
  return Boolean(message.file_url || message.file_uuid)
}

/**
 * 发送时间是否还在撤回窗口内（按毫秒算：发出 2 分 00 秒以内）。
 * 旧版用 date-fns 的 `differenceInMinutes` 截断到整分钟，2 分 59 秒也算在内；这里收紧到真正的 2 分钟，
 * 免得菜单里有「撤回」但接口按超时拒绝。时间解析不出来或在未来视为不可撤回。
 */
export function withinRecallWindow(sendTime: string, now: Date = new Date()): boolean {
  const elapsed = now.getTime() - new Date(sendTime).getTime()
  if (!Number.isFinite(elapsed) || elapsed < 0) return false
  return elapsed <= RECALL_WINDOW_MS
}
