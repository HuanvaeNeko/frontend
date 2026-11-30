/**
 * AI 助手页（HIG / Liquid Glass，/app/ai-chat）。
 * 逻辑移植自 Fluent 版（`src/features/fluent/ai/AiChatPage.tsx`）：同样的 `aiChatApi.send` / 自定义 API 两条路径，
 * 本地会话列表（`./sessions.ts`）——后端没有会话列表接口，会话只存在浏览器里；后端不流式返回，"思考中"只是一个转圈 + 可取消。
 * 界面：会话栏与对话都画在不透明的内容面板里；底部是悬浮的 Liquid Glass 输入条（iMessage 风格）。
 */
import { type FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Bot, Download, Eraser, PanelLeft, PanelLeftClose, Plus, Settings, Sparkles, SquareStop, X } from 'lucide-react'
import { aiChatApi } from '@/features/ai/api/aiChat'
import { useShellFold } from '@/components/shell/useShellFold'
import { useI18n } from '@/i18n/I18nProvider'
import { useApiConfigStore } from '@/store/apiConfig'
import { useWSStore } from '@/store/wsStore'
import type { ChatMessage } from '@/types'
import { AuthField } from '../auth/AuthCard'
import { Button, Glyph, IconButton, LiquidGlass, Sheet, Text, TextField, Toggle, Toolbar, ToolbarFlex, useConfirm } from '../design'
import { UiEmptyPane, UiSpinner } from '../framework'
import { useUiToast } from '../framework/toast'
import { type AiSession, useAiSessionsStore } from './sessions'
import './ai.css'

const LOCAL_TEXT = {
  'zh-CN': {
    newChat: '新对话',
    untitled: '新对话',
    sessions: '会话',
    collapse: '收起会话',
    closeSessions: '关闭会话列表',
    deleteSession: '删除会话',
    confirmDeleteTitle: '删除这个会话？',
    confirmDeleteDesc: '会话里的消息会一起删除，无法恢复。',
    offline: '离线',
    emptyHint: '问我任何问题，或者从下面的推荐开始。',
    charCount: '{n} / 2000',
    errorTitle: '出错了',
    cancel: '取消',
  },
  'en-US': {
    newChat: 'New chat',
    untitled: 'New chat',
    sessions: 'Chats',
    collapse: 'Collapse',
    closeSessions: 'Close chats',
    deleteSession: 'Delete chat',
    confirmDeleteTitle: 'Delete this chat?',
    confirmDeleteDesc: 'Its messages will be deleted too. This cannot be undone.',
    offline: 'Offline',
    emptyHint: 'Ask me anything, or start with a suggestion below.',
    charCount: '{n} / 2000',
    errorTitle: 'Something went wrong',
    cancel: 'Cancel',
  },
} as const

type Locale = keyof typeof LOCAL_TEXT

const INPUT_MAX_LENGTH = 2000
const QUICK_PROMPTS: Array<{ labelKey: string; textKey: string }> = [
  { labelKey: 'aiChat.prompts.introLabel', textKey: 'aiChat.prompts.introText' },
  { labelKey: 'aiChat.prompts.featuresLabel', textKey: 'aiChat.prompts.featuresText' },
  { labelKey: 'aiChat.prompts.topicsLabel', textKey: 'aiChat.prompts.topicsText' },
  { labelKey: 'aiChat.prompts.codeLabel', textKey: 'aiChat.prompts.codeText' },
]

function formatClock(timestamp: number): string {
  const d = new Date(timestamp)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatExportTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString()
}

/** 导出为纯文本（与旧版 AiChatPage 同格式），返回文件名 */
export function exportSessionAsText(session: AiSession, me: string, assistant: string): { blob: Blob; fileName: string } {
  const lines = session.messages.map((m) => `[${formatExportTime(m.timestamp)}] ${m.role === 'user' ? me : assistant}: ${m.content}`)
  const blob = new Blob([lines.join('\n\n')], { type: 'text/plain;charset=utf-8' })
  const day = new Date().toISOString().slice(0, 10)
  return { blob, fileName: `ai-chat-${day}.txt` }
}

export default function AiChatPage() {
  const { t, locale } = useI18n()
  const text = LOCAL_TEXT[locale as Locale] ?? LOCAL_TEXT['zh-CN']
  const toast = useUiToast()
  const fold = useShellFold()
  const wide = fold !== 'phone'
  // null = 跟随断点：宽屏默认展开会话栏，窄屏默认收起（窄屏下再展开就是覆盖层）
  const [sessionsOpen, setSessionsOpen] = useState<boolean | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  const { confirm, dialog } = useConfirm()
  const connected = useWSStore((s) => s.connected)

  const sessions = useAiSessionsStore((s) => s.sessions)
  const activeId = useAiSessionsStore((s) => s.activeId)
  const ensureSession = useAiSessionsStore((s) => s.ensureSession)
  const createSession = useAiSessionsStore((s) => s.createSession)
  const selectSession = useAiSessionsStore((s) => s.selectSession)
  const removeSession = useAiSessionsStore((s) => s.removeSession)
  const renameFromMessage = useAiSessionsStore((s) => s.renameFromMessage)
  const appendMessage = useAiSessionsStore((s) => s.appendMessage)
  const setConversationId = useAiSessionsStore((s) => s.setConversationId)
  const clearMessages = useAiSessionsStore((s) => s.clearMessages)

  const useCustomApi = useApiConfigStore((s) => s.useCustomApi)
  const aiApiUrl = useApiConfigStore((s) => s.aiApiUrl)
  const aiApiKey = useApiConfigStore((s) => s.aiApiKey)
  const setApiConfig = useApiConfigStore((s) => s.setApiConfig)
  const resetApiConfig = useApiConfigStore((s) => s.resetToDefault)

  // 没有任何会话时建一个；激活会话被删掉时 ensureSession 内部会回落到列表第一个
  const sessionCount = sessions.length
  useEffect(() => {
    if (sessionCount === 0 || !activeId) ensureSession()
  }, [sessionCount, activeId, ensureSession])

  const active = useMemo(() => sessions.find((s) => s.id === activeId) ?? null, [sessions, activeId])

  // 输入框随内容长高，最多约 5 行（input 只作为“内容变了”的触发信号，高度从 DOM 读）
  // biome-ignore lint/correctness/useExhaustiveDependencies: 见上
  useLayoutEffect(() => {
    const el = composerRef.current
    if (!el) return
    el.style.height = '0px'
    const next = Math.min(Math.max(el.scrollHeight, 36), 118)
    el.style.height = `${next}px`
  }, [input])

  // 新消息到达时贴到底部
  const messageCount = active?.messages.length ?? 0
  // biome-ignore lint/correctness/useExhaustiveDependencies: 这三个值只作为"该滚到底了"的信号，不需要在 effect 里读取
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messageCount, busy, activeId])

  const sendToAI = async (userMessage: string): Promise<string> => {
    abortRef.current = new AbortController()
    const signal = abortRef.current.signal
    if (!useCustomApi) {
      try {
        const result = await aiChatApi.send(userMessage, active?.conversationId ?? null, signal)
        if (activeId) setConversationId(activeId, result.conversation_id)
        return result.reply
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw new Error(t('aiChat.errors.cancelled'), { cause: err })
        throw err
      }
    }

    // 自定义 API：用户自备的第三方地址，响应形状未知，沿用旧版的宽松解析
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (aiApiKey) headers['X-API-Key'] = aiApiKey
    const history = (active?.messages ?? []).map((m) => ({ role: m.role, content: m.content }))
    history.push({ role: 'user', content: userMessage })
    try {
      const response = await fetch(aiApiUrl, {
        method: 'POST',
        headers,
        // 会话制下没有 accessToken 可读——凭证是 httpOnly cookie，同源请求浏览器自动带上
        credentials: 'same-origin',
        body: JSON.stringify({ messages: history, message: userMessage, stream: false }),
        signal,
      })
      if (!response.ok) {
        const errorData = (await response.json().catch(() => ({}))) as { error?: string; message?: string }
        throw new Error(errorData.error || errorData.message || t('aiChat.errors.requestFailed', { status: response.status }))
      }
      const data = (await response.json()) as {
        content?: string
        message?: string
        response?: string
        reply?: string
        choices?: Array<{ message?: { content?: string } }>
      }
      return data.content || data.message || data.response || data.reply || data.choices?.[0]?.message?.content || t('aiChat.errors.noReply')
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw new Error(t('aiChat.errors.cancelled'), { cause: err })
      throw err
    }
  }

  const sendMessage = async () => {
    const content = input.trim()
    if (!content || busy) return
    const id = ensureSession()
    const userMessage: ChatMessage = { role: 'user', content, timestamp: Date.now() }
    renameFromMessage(id, content)
    appendMessage(id, userMessage)
    setInput('')
    setBusy(true)
    setError(null)
    try {
      const reply = await sendToAI(content)
      appendMessage(id, { role: 'assistant', content: reply, timestamp: Date.now() })
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : t('aiChat.errors.sendFailed')
      setError(errorMessage)
      appendMessage(id, { role: 'assistant', content: t('aiChat.errors.bubble', { message: errorMessage }), timestamp: Date.now() })
    } finally {
      setBusy(false)
    }
  }

  const cancel = () => {
    abortRef.current?.abort()
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendMessage()
  }

  const onExport = () => {
    if (!active) return
    const { blob, fileName } = exportSessionAsText(active, t('aiChat.me'), t('aiChat.assistant'))
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    toast.success(t('aiChat.exportSuccess'), t('aiChat.exportSuccessDesc'))
  }

  const requestClear = async () => {
    const ok = await confirm({
      title: t('aiChat.clear'),
      message: t('aiChat.confirmClear'),
      confirmLabel: t('aiChat.clear'),
      cancelLabel: text.cancel,
      destructive: true,
    })
    if (!ok) return
    if (activeId) clearMessages(activeId)
    setError(null)
  }

  // 删除会话是不可恢复的（消息一起没）：先确认，和「清空」一样走 useConfirm。
  const requestDeleteSession = async (id: string) => {
    const ok = await confirm({
      title: text.confirmDeleteTitle,
      message: text.confirmDeleteDesc,
      confirmLabel: text.deleteSession,
      cancelLabel: text.cancel,
      destructive: true,
    })
    if (!ok) return
    removeSession(id)
  }

  const quickPrompts = (
    <div className="hig-ai-prompts" data-testid="ai-quick-prompts">
      {QUICK_PROMPTS.map((prompt) => (
        <Button key={prompt.labelKey} variant="gray" size="small" onClick={() => setInput(t(prompt.textKey))}>
          <Glyph icon={Sparkles} size={17} />
          {t(prompt.labelKey)}
        </Button>
      ))}
    </div>
  )

  const showSessions = sessionsOpen ?? wide
  const hasMessages = (active?.messages.length ?? 0) > 0
  const greeting = active && active.messages.length === 0 && active.updatedAt !== active.createdAt ? t('aiChat.cleared') : t('aiChat.greeting')
  const empty = active !== null && !hasMessages && !busy

  return (
    <div className="hig-ai">
      {showSessions && !wide ? (
        <button type="button" className="hig-ai-scrim" aria-label={text.closeSessions} onClick={() => setSessionsOpen(false)} />
      ) : null}
      {showSessions ? (
        <aside className="hig-ai-sessions" data-testid="ai-sessions" data-overlay={wide ? undefined : 'true'}>
          <div className="hig-ai-sessions-header">
            <Text as="h2" variant="title3">
              {text.sessions}
            </Text>
            <IconButton label={text.collapse} onClick={() => setSessionsOpen(false)}>
              <Glyph icon={PanelLeftClose} size={20} />
            </IconButton>
          </div>
          <Button variant="prominent" onClick={createSession} data-testid="ai-new-session" className="hig-ai-new-session">
            <Glyph icon={Plus} size={17} />
            {text.newChat}
          </Button>
          <div className="hig-ai-session-list">
            {sessions.map((session) => {
              const selected = session.id === activeId
              return (
                <div key={session.id} className="hig-ai-session" data-selected={selected ? 'true' : undefined}>
                  <button
                    type="button"
                    className="hig-ai-session-item"
                    onClick={() => {
                      selectSession(session.id)
                      // 窄屏下会话栏是覆盖层，选中后让位给对话
                      if (!wide) setSessionsOpen(false)
                    }}
                    aria-current={selected ? 'true' : undefined}
                    data-testid="ai-session-item"
                  >
                    <span className="hig-ai-session-title">{session.title || text.untitled}</span>
                    <span className="hig-ai-session-time">{formatClock(session.updatedAt)}</span>
                  </button>
                  <IconButton label={text.deleteSession} className="hig-ai-session-delete" onClick={() => void requestDeleteSession(session.id)} data-testid="ai-session-delete">
                    <Glyph icon={X} size={17} />
                  </IconButton>
                </div>
              )
            })}
          </div>
        </aside>
      ) : null}

      <section className="hig-ai-main" aria-label={t('aiChat.assistant')}>
        <Toolbar>
          {showSessions ? null : (
            <IconButton label={text.sessions} onClick={() => setSessionsOpen(true)}>
              <Glyph icon={PanelLeft} size={20} />
            </IconButton>
          )}
          <span className="hig-row-icon" style={{ background: 'linear-gradient(135deg, var(--sys-indigo), var(--sys-purple))' }}>
            <Glyph icon={Bot} size={17} />
          </span>
          <div className="hig-ai-heading">
            <span className="hig-ai-title">
              <Text as="span" variant="headline">
                {t('aiChat.assistant')}
              </Text>
              <span className="hig-badge" data-variant="neutral" data-connected={connected ? 'true' : undefined}>
                {connected ? t('layout.online') : text.offline}
              </span>
            </span>
            <Text as="span" variant="caption" tone="secondary" className="hig-ai-subtitle">
              {useCustomApi ? t('aiChat.subtitleCustomApi') : t('aiChat.subtitle')}
            </Text>
          </div>
          <ToolbarFlex />
          <IconButton label={t('aiChat.export')} onClick={onExport} disabled={!hasMessages}>
            <Glyph icon={Download} size={20} />
          </IconButton>
          <IconButton label={t('aiChat.clear')} onClick={() => void requestClear()} disabled={!hasMessages}>
            <Glyph icon={Eraser} size={20} />
          </IconButton>
          <IconButton label={t('chat.page.settings')} onClick={() => setSettingsOpen(true)}>
            <Glyph icon={Settings} size={20} />
          </IconButton>
        </Toolbar>

        {empty ? (
          <div className="hig-ai-scroll">
            <div className="hig-ai-empty">
              <UiEmptyPane title={greeting} action={quickPrompts}>
                {text.emptyHint}
              </UiEmptyPane>
            </div>
          </div>
        ) : (
          <div className="hig-ai-scroll">
            <div className="hig-ai-thread">
              {active?.messages.map((message) => (
                <MessageBubble key={`${message.timestamp}:${message.role}:${message.content.length}`} sender={message.role} content={message.content} timestamp={message.timestamp} assistant={t('aiChat.assistant')} me={t('aiChat.me')} />
              ))}
              {busy ? (
                <div className="hig-ai-thinking" role="status" data-testid="ai-thinking">
                  <UiSpinner size={16} />
                  <Text as="span" variant="body">
                    {t('aiChat.thinking')}
                  </Text>
                  <Button variant="plain" size="small" onClick={cancel}>
                    {t('chat.window.cancel')}
                  </Button>
                </div>
              ) : null}
              {error ? (
                <div className="hig-ai-error" role="alert">
                  <div className="hig-ai-error-text">
                    <Text as="span" variant="headline">
                      {text.errorTitle}
                    </Text>
                    <Text as="span" variant="callout">
                      {error}
                    </Text>
                  </div>
                  <IconButton label={t('common.close')} onClick={() => setError(null)}>
                    <Glyph icon={X} size={17} />
                  </IconButton>
                </div>
              ) : null}
              <div ref={messagesEndRef} />
            </div>
          </div>
        )}

        <div className="hig-ai-composer-wrap">
          <form onSubmit={onSubmit} aria-label={t('aiChat.placeholder')} className="hig-ai-composer-form">
            <LiquidGlass className="hig-ai-composer" radius={input.includes('\n') ? 22 : undefined}>
              <TextField
                multiline
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, INPUT_MAX_LENGTH))}
                placeholder={t('aiChat.placeholder')}
                maxLength={INPUT_MAX_LENGTH}
                disabled={busy}
                data-testid="ai-composer"
                aria-label={t('aiChat.placeholder')}
                ref={(el) => {
                  composerRef.current = el as unknown as HTMLTextAreaElement | null
                }}
                onKeyDown={(event) => {
                  // Enter 发送、Shift+Enter 换行，与旧版一致；输入法组字时的 Enter 不算
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    void sendMessage()
                  }
                }}
              />
              {busy ? (
                <IconButton label={t('chat.window.cancel')} variant="gray" onClick={cancel} data-testid="ai-stop">
                  <Glyph icon={SquareStop} size={20} />
                </IconButton>
              ) : (
                <IconButton label={t('chat.window.send')} variant="prominent" type="submit" disabled={!input.trim()} data-testid="ai-send">
                  <Glyph icon={ArrowUp} size={20} />
                </IconButton>
              )}
            </LiquidGlass>
          </form>
          <span className="hig-ai-count">{text.charCount.replace('{n}', String(input.length))}</span>
          {/* 第一条消息发出后推荐问题也要能用（旧版一直放在输入条下面）；生成中收起，避免误触 */}
          {hasMessages && !busy ? <div className="hig-ai-composer-prompts">{quickPrompts}</div> : null}
        </div>
      </section>

      {dialog}

      <Sheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t('aiChat.config.title')}
        footer={
          <>
            <Button variant="plain" onClick={resetApiConfig}>
              {t('aiChat.config.reset')}
            </Button>
            <Button variant="prominent" onClick={() => setSettingsOpen(false)}>
              {t('aiChat.config.done')}
            </Button>
          </>
        }
      >
        <div className="hig-ai-config">
          <Text as="p" variant="callout" tone="secondary">
            {t('aiChat.config.description')}
          </Text>
          <div className="hig-row">
            <span className="hig-row-main">
              <span className="hig-row-title">{t('aiChat.config.useCustom')}</span>
            </span>
            <Toggle label={t('aiChat.config.useCustom')} checked={useCustomApi} onChange={(checked) => setApiConfig({ useCustomApi: checked })} />
          </div>
          <AuthField label="AI API URL" htmlFor="ai-api-url">
            <TextField id="ai-api-url" value={aiApiUrl} onChange={(e) => setApiConfig({ aiApiUrl: e.target.value })} disabled={!useCustomApi} />
          </AuthField>
          <AuthField label="AI API Key" htmlFor="ai-api-key">
            <TextField id="ai-api-key" type="password" value={aiApiKey} onChange={(e) => setApiConfig({ aiApiKey: e.target.value })} disabled={!useCustomApi} placeholder={t('aiChat.config.keyPlaceholder')} />
          </AuthField>
        </div>
      </Sheet>
    </div>
  )
}

function MessageBubble({ sender, content, timestamp, assistant, me }: { sender: ChatMessage['role']; content: string; timestamp: number; assistant: string; me: string }) {
  const isUser = sender === 'user'
  return (
    <div className="hig-ai-msg" data-testid="ai-message" data-role={sender}>
      {!isUser ? (
        <span className="hig-ai-msg-avatar" aria-hidden="true">
          <Glyph icon={Bot} size={17} />
        </span>
      ) : null}
      <span className="hig-ai-msg-stack">
        <span className="hig-bubble" data-own={isUser ? 'true' : undefined}>
          {content}
        </span>
        <span className="hig-ai-msg-meta">
          {isUser ? me : assistant} · {formatClock(timestamp)}
        </span>
      </span>
    </div>
  )
}
