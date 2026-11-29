import { useChatStore } from '@/features/chat/store/chatStore'
import { UiEmptyPane } from '../framework'

/** 占位：聊天窗口由后续提交补上。 */
export function ChatWindowPane() {
  const conversation = useChatStore((s) => s.selectedConversation)
  return <UiEmptyPane title={conversation?.name ?? ''} />
}
