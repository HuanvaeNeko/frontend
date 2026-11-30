import { useParams } from 'react-router'
import ChatPage from '@/features/hig/chat/ChatPage'

// /app/chat 和 /app/chat/:conversationId 都落在这里：子路由文件曾经单独存在，
// 但父路由不渲染 Outlet，子路由永远挂不上——干脆合成一个，少一层坑。
export default function UiChatRoute() {
  const { conversationId } = useParams()
  return <ChatPage conversationId={conversationId} />
}
