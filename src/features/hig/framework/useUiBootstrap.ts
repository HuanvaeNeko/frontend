import { useEffect } from 'react'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { useRealtimeMessages } from '@/features/chat/hooks/useRealtimeMessages'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { usePathname } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { useWSStore } from '@/store/wsStore'

/**
 * 应用壳的挂载副作用，整个 `/app/*` 每次只跑一份：
 * 连 WebSocket、拉资料、好友、群，注册实时消息的处理器，并把当前路径记成「上次访问路径」
 * （`app-index.tsx` 进 `/app` 时据此恢复落点；登出时由 sessionScope 清掉）。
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
    if (pathname.startsWith(ROUTES.webAppRoot)) {
      try {
        localStorage.setItem('last_visited_path', pathname)
      } catch {
        // 隐私模式等拿不到 localStorage：记不住就下次落在默认页
      }
    }
  }, [pathname])

  // 实时消息的处理器注册；返回 null，只认副作用。
  useRealtimeMessages()
}
