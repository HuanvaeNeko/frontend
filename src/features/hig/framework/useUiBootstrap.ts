import { useEffect } from 'react'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { useRealtimeMessages } from '@/features/chat/hooks/useRealtimeMessages'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { usePathname } from '@/lib/navigation'
import { UI_RESTORE_PREFIXES } from './routes'
import { useWSStore } from '@/store/wsStore'

/**
 * 应用壳的挂载副作用，整个 `/app/*` 每次只跑一份：
 * 连 WebSocket、拉资料、好友、群，注册实时消息的处理器，并把当前路径记成「上次访问路径」
 * （`app-index.tsx` 进 `/app` 时据此恢复落点；登出时由 sessionScope 清掉）。
 * 只记主页面（消息 / 联系人 / 设置，见 UI_RESTORE_PREFIXES）：资料页、授权页这类从通知或外链
 * 进来的页面不该在下次打开 `/app` 时又被翻出来，白名单和 `app-index.tsx` 的恢复逻辑对齐。
 */
export function useUiBootstrap() {
  const userId = useAuthStore((s) => s.user?.user_id)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const connect = useWSStore((s) => s.connect)
  const loadProfile = useProfileStore((s) => s.loadProfile)
  const loadFriends = useFriendsStore((s) => s.loadFriends)
  const loadPendingRequests = useFriendsStore((s) => s.loadPendingRequests)
  const loadSentRequests = useFriendsStore((s) => s.loadSentRequests)
  const loadMyGroups = useGroupStore((s) => s.loadMyGroups)
  const pathname = usePathname()

  useEffect(() => {
    if (!userId || !isAuthenticated) return
    connect()
    loadProfile().catch(console.error)
    loadFriends().catch(console.error)
    loadPendingRequests().catch(console.error)
    loadSentRequests().catch(console.error)
    loadMyGroups().catch(console.error)
  }, [userId, isAuthenticated, connect, loadProfile, loadFriends, loadPendingRequests, loadSentRequests, loadMyGroups])

  useEffect(() => {
    // 只在主页面记；离开主页面（比如去资料页）不清掉，这样回来时还能落在最后一次看的主页面
    if (!UI_RESTORE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return
    try {
      localStorage.setItem('last_visited_path', pathname)
    } catch {
      // 隐私模式等拿不到 localStorage：记不住就下次落在默认页
    }
  }, [pathname])

  // 实时消息的处理器注册；返回 null，只认副作用。
  useRealtimeMessages()
}
