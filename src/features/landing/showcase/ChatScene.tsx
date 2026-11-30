import { CheckCheck, FileText, Quote } from 'lucide-react'
import { m, useReducedMotion } from 'motion/react'
import { Text, iconProps } from '@/features/hig/design'
import type { ChatMessage } from './showcaseContent'

/**
 * 聊天场景：引用回复、@ 提醒、代码块、文件卡片都在对话里。
 *
 * 气泡的 spring 入场只在「场景切入」时播：ShowcaseWindow 的 AnimatePresence 带 initial={false}，
 * 首帧（SSR 和水合首帧）的气泡直接落在完成态，不会先隐掉再飞进来；之后每次切回这个场景
 * 才按 60ms 一个的节奏弹入。
 */
export default function ChatScene({ messages, animate }: { messages: ChatMessage[]; animate: boolean }) {
  const reduceMotion = useReducedMotion()
  return (
    <div className="showcase-msgs">
      {messages.map((message, index) => {
        if (message.kind === 'system') {
          return (
            <span key={message.id} className="showcase-system">
              {message.text}
            </span>
          )
        }
        const own = 'own' in message && message.own === true
        return (
          <m.div
            key={message.id}
            className="showcase-msg"
            data-own={own ? 'true' : undefined}
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={
              reduceMotion || !animate
                ? { duration: 0 }
                : { type: 'spring', stiffness: 420, damping: 32, delay: index * 0.06 }
            }
          >
            {!own && <Text variant="caption" tone="secondary" className="showcase-msg-author">{message.author}</Text>}
            {message.kind === 'quote' ? (
              <>
                <span className="showcase-quote">
                  <Quote size={13} strokeWidth={2} aria-hidden />
                  <span>
                    <Text variant="caption" tone="secondary">{message.quote.author}</Text>
                    <Text variant="subheadline" tone="secondary" className="hig-truncate">{message.quote.text}</Text>
                  </span>
                </span>
                <span className="hig-bubble" data-own={own ? 'true' : undefined}>
                  {renderMention(message.text, message.mention)}
                </span>
              </>
            ) : null}
            {message.kind === 'code' ? (
              <>
                <span className="hig-bubble">{message.text}</span>
                <span className="showcase-code">
                  <span className="showcase-code-lang">{message.language}</span>
                  <code>{message.code}</code>
                </span>
              </>
            ) : null}
            {message.kind === 'file' ? (
              <span className="showcase-file">
                <span className="showcase-file-icon">
                  <FileText {...iconProps(20)} />
                </span>
                <span className="showcase-file-main">
                  <Text variant="headline" className="hig-truncate">{message.file.name}</Text>
                  <Text variant="caption" tone="secondary">{message.file.size} · PDF</Text>
                </span>
              </span>
            ) : null}
            {message.kind === 'text' ? (
              <span className="hig-bubble" data-own={own ? 'true' : undefined}>
                {renderMention(message.text)}
              </span>
            ) : null}
            {own && (
              <Text variant="caption" tone="tertiary" className="showcase-msg-meta">
                <CheckCheck size={12} strokeWidth={2} aria-hidden />
              </Text>
            )}
          </m.div>
        )
      })}
    </div>
  )
}

/** 把「@某人」渲染成 tint 色：这里只认消息里显式给的 mention，不做任意文本匹配。 */
function renderMention(text: string, mention?: string) {
  if (!mention) return text
  const at = text.indexOf(`@${mention}`)
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <span className="showcase-mention">@{mention}</span>
      {text.slice(at + mention.length + 1)}
    </>
  )
}
