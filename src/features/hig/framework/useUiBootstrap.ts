import { useEffect } from 'react'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useFriendsStore } from '@/features/chat/store/friendsStore'
import { useGroupStore } from '@/features/chat/store/groupStore'
import { useRealtimeMessages } from '@/features/chat/hooks/useRealtimeMessages'
import { useProfileStore } from '@/features/profile/store/profileStore'
import { useWSStore } from '@/store/wsStore'

/**
 * `/ui` 壳的挂载副作用，和 `app-shell.tsx` 里的 `useShellBootstrap` 做同一批事：
 * 连 WebSocket、拉资料、好友、群。这里没有把它导出复用，是因为那边还顺带写了
 * `last_visited_path`——预览版不该改用户下次进现网时落在哪一页。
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

  useEffect(() => {
    if (!userId || !isAuthenticated) return
    connect()
    loadProfile().catch(console.error)
    loadFriends().catch(console.error)
    loadPendingRequests().catch(console.error)
    loadSentRequests().catch(console.error)
    loadMyGroups().catch(console.error)
  }, [userId, isAuthenticated, connect, loadProfile, loadFriends, loadPendingRequests, loadSentRequests, loadMyGroups])

  // 实时消息的处理器注册；返回 null，只认副作用。
  useRealtimeMessages()
}
