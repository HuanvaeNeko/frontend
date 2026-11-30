import { toAbsoluteApiUrl } from '@/lib/apiConfig'
import { Avatar } from '../design'

export interface UserAvatarProps {
  name: string
  /** 头像地址；相对路径会按 API 基址补全，空值直接走姓名首字。 */
  src?: string | null
  size?: number
  className?: string
}

/** 预览版统一的头像：有图用图，没图用姓名首字（灰底），颜色跟着主题走。 */
export function UserAvatar({ name, src, size = 36, className }: UserAvatarProps) {
  return <Avatar name={name} src={toAbsoluteApiUrl(src)} size={size} className={className} />
}
