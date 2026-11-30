/**
 * AI 助手的本地会话列表。
 * 后端只有 `POST /api/chat`（按 `conversation_id` 保留上下文），没有会话列表接口，
 * 所以会话只存在浏览器里；用 `sessionScopedLocalStorage` 落盘，登出时随账号作用域一起清掉。
 */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { registerSessionReset, sessionScopedLocalStorage } from '@/lib/sessionScope'
import type { ChatMessage } from '@/types'

export type AiSession = {
  id: string
  title: string
  conversationId: string | null
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

export const AI_SESSIONS_STORAGE_KEY = 'ui-ai-sessions'
/** 本地最多留这么多会话，超出时淘汰最久未更新的，避免 localStorage 无限增长 */
export const MAX_AI_SESSIONS = 50
const TITLE_MAX_LENGTH = 24

type AiSessionsState = {
  sessions: AiSession[]
  activeId: string | null
  /** 保证至少有一个会话，返回它的 id */
  ensureSession: () => string
  createSession: () => string
  selectSession: (id: string) => void
  removeSession: (id: string) => void
  renameFromMessage: (id: string, message: string) => void
  appendMessage: (id: string, message: ChatMessage) => void
  setConversationId: (id: string, conversationId: string | null) => void
  clearMessages: (id: string) => void
}

export function newSessionId(): string {
  return `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function makeSession(): AiSession {
  const now = Date.now()
  return { id: newSessionId(), title: '', conversationId: null, messages: [], createdAt: now, updatedAt: now }
}

function trimSessions(sessions: AiSession[]): AiSession[] {
  if (sessions.length <= MAX_AI_SESSIONS) return sessions
  return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_AI_SESSIONS)
}

export const useAiSessionsStore = create<AiSessionsState>()(
  persist(
    (set, get) => ({
      sessions: [],
      activeId: null,
      ensureSession: () => {
        const { sessions, activeId } = get()
        const existing = sessions.find((s) => s.id === activeId) ?? sessions[0]
        if (existing) {
          if (activeId !== existing.id) set({ activeId: existing.id })
          return existing.id
        }
        const session = makeSession()
        set({ sessions: [session], activeId: session.id })
        return session.id
      },
      createSession: () => {
        const session = makeSession()
        set((state) => ({ sessions: trimSessions([session, ...state.sessions]), activeId: session.id }))
        return session.id
      },
      selectSession: (id) => {
        if (get().sessions.some((s) => s.id === id)) set({ activeId: id })
      },
      removeSession: (id) => {
        set((state) => {
          const sessions = state.sessions.filter((s) => s.id !== id)
          const activeId = state.activeId === id ? (sessions[0]?.id ?? null) : state.activeId
          return { sessions, activeId }
        })
      },
      renameFromMessage: (id, message) => {
        const title = message.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX_LENGTH)
        if (!title) return
        set((state) => ({ sessions: state.sessions.map((s) => (s.id === id && !s.title ? { ...s, title } : s)) }))
      },
      appendMessage: (id, message) => {
        set((state) => ({ sessions: state.sessions.map((s) => (s.id === id ? { ...s, messages: [...s.messages, message], updatedAt: Date.now() } : s)) }))
      },
      setConversationId: (id, conversationId) => {
        set((state) => ({ sessions: state.sessions.map((s) => (s.id === id ? { ...s, conversationId } : s)) }))
      },
      clearMessages: (id) => {
        set((state) => ({ sessions: state.sessions.map((s) => (s.id === id ? { ...s, messages: [], conversationId: null, title: '', updatedAt: Date.now() } : s)) }))
      },
    }),
    { name: AI_SESSIONS_STORAGE_KEY, storage: createJSONStorage(() => sessionScopedLocalStorage) }
  )
)

// 换账号登录时不能看到上一个人的会话：会话结束时把内存副本清空（落盘副本由 endSession 删除）
registerSessionReset(() => {
  useAiSessionsStore.setState({ sessions: [], activeId: null })
})
