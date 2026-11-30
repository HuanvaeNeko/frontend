import {
  File,
  FileCode,
  FileSpreadsheet,
  FileText,
  FileType as FileTypeIcon,
  Film,
  FolderArchive,
  Image,
  Music,
  Presentation,
} from 'lucide-react'
import { type FileType, type StorageLocation, storageApi } from '@/api/storage'
import type { Message } from '@/features/chat/api/messages'
import type { HigIcon } from '../design'

/**
 * 预览版内部统一的消息形状：store 里的 `Message`，再并上群消息才会带的字段
 * （WS 实时插入的群消息会把它们直接挂在 Message 上；类型层面按可选处理）。
 * `message_type` 运行时还会出现 system / card / meeting_invite / group_card，比较时按字符串处理。
 */
export type ChatMessage = Message & {
  group_id?: string
  sender_nickname?: string | null
  sender_avatar_url?: string | null
  is_recalled?: boolean
}

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024 * 1024

export interface UploadKind {
  fileType: FileType
  messageType: 'image' | 'video' | 'file'
}

/** 和旧 ChatWindow 的 `getFileType` 同一套判定：按 MIME 分三类，再按会话类型选 storage 的 fileType。 */
export function classifyUpload(file: File, conversationType: 'friend' | 'group'): UploadKind {
  const scope = conversationType === 'friend' ? 'friend' : 'group'
  if (file.type.startsWith('image/')) return { fileType: `${scope}_image`, messageType: 'image' }
  if (file.type.startsWith('video/')) return { fileType: `${scope}_video`, messageType: 'video' }
  return { fileType: `${scope}_document`, messageType: 'file' }
}

export function storageLocationFor(conversationType: 'friend' | 'group'): StorageLocation {
  return conversationType === 'friend' ? 'friend_messages' : 'group_files'
}

/** `file_url` 形如 `…/api/storage/file/{uuid}` 或 `…/friends_file/{uuid}`；和旧 MessageImage 的提取规则一致。 */
export function extractUuidFromUrl(url: string): string | null {
  const match = url.match(/\/(?:file|friends_file)\/([a-f0-9-]{36})(?:\/|$|\?)/i)
  return match ? match[1] : null
}

/** MinIO 预签名 URL 自带签名，可以直接访问，不必再换一次。 */
export function isPresignedUrl(url: string): boolean {
  return url.includes('X-Amz-Signature=') || url.includes('x-amz-signature=')
}

async function resolveUrl(
  message: Pick<ChatMessage, 'file_uuid' | 'file_url'>,
  conversationType: 'friend' | 'group',
  mode: 'preview' | 'download',
): Promise<string | null> {
  if (message.file_url && isPresignedUrl(message.file_url)) return message.file_url
  const uuid = message.file_uuid ?? (message.file_url ? extractUuidFromUrl(message.file_url) : null)
  if (!uuid) return message.file_url
  return conversationType === 'friend'
    ? storageApi.getFriendFilePresignedUrl(uuid, mode)
    : storageApi.getPresignedUrl(uuid, mode)
}

/** 图片/视频/文件预览地址：好友消息走 `getFriendFilePresignedUrl`，群消息走 `getPresignedUrl`。 */
export function resolvePreviewUrl(message: Pick<ChatMessage, 'file_uuid' | 'file_url'>, conversationType: 'friend' | 'group') {
  return resolveUrl(message, conversationType, 'preview')
}

/** 下载地址：同上，只是 mode 换成 download（旧 ChatWindow 的 `handleFileDownload`）。 */
export function resolveDownloadUrl(message: Pick<ChatMessage, 'file_uuid' | 'file_url'>, conversationType: 'friend' | 'group') {
  return resolveUrl(message, conversationType, 'download')
}

const EXT_ICONS: Array<[RegExp, HigIcon]> = [
  [/\.pdf$/i, FileText],
  [/\.(doc|docx|rtf|odt)$/i, FileTypeIcon],
  [/\.(xls|xlsx|csv|ods)$/i, FileSpreadsheet],
  [/\.(ppt|pptx|odp|key)$/i, Presentation],
  [/\.(zip|rar|7z|tar|gz|bz2|xz)$/i, FolderArchive],
  [/\.(png|jpe?g|gif|webp|bmp|svg|avif|heic)$/i, Image],
  [/\.(mp4|mov|avi|mkv|webm|m4v)$/i, Film],
  [/\.(mp3|wav|flac|aac|ogg|m4a)$/i, Music],
  [/\.(js|ts|tsx|jsx|json|css|html|py|go|rs|java|sh|yml|yaml|toml|xml|md)$/i, FileCode],
]

/** 按扩展名挑 lucide 图标；认不出来用通用文档图标。 */
export function fileIconFor(name: string | null | undefined): HigIcon {
  const n = name ?? ''
  for (const [re, icon] of EXT_ICONS) if (re.test(n)) return icon
  return File
}
