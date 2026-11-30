import { Laptop } from 'lucide-react'
import { Text, } from '@/features/hig/design'
import { useShowcaseContent } from './showcaseContent'

/**
 * 多端同步场景：对话面板里一条「已同步到 n 台设备」的系统行 + 同一段对话。
 * 手机框由 ShowcaseWindow 在 scene === 'sync' 时挂到窗口旁边（它要和窗口一起定位）。
 */
export default function SyncScene() {
  const content = useShowcaseContent()
  const { status, messages } = content.sync
  return (
    <div className="showcase-msgs showcase-sync">
      <span className="showcase-system">
        <Laptop size={12} strokeWidth={2} aria-hidden />
        {status}
      </span>
      {messages.map((message) => (
        <div key={message.id} className="showcase-msg" data-own={message.own ? 'true' : undefined}>
          <span className="hig-bubble" data-own={message.own ? 'true' : undefined}>
            {message.text}
          </span>
        </div>
      ))}
    </div>
  )
}

/** 手机框：和桌面窗口里同一段对话，小一号；纯展示。 */
export function PhoneFrame() {
  const content = useShowcaseContent()
  const { messages, phoneTime } = content.sync
  const { chatHeader } = content
  return (
    <div className="showcase-phone">
      <div className="showcase-phone-screen">
        <div className="showcase-phone-status">
          <Text variant="caption">{phoneTime}</Text>
          <span className="showcase-phone-notch" />
          <span className="showcase-phone-signal" aria-hidden="true" />
        </div>
        <div className="showcase-phone-head">
          <Text variant="headline" className="hig-truncate">
            {chatHeader.name}
          </Text>
        </div>
        <div className="showcase-phone-msgs">
          {messages.map((message) => (
            <span key={message.id} className="hig-bubble" data-own={message.own ? 'true' : undefined}>
              {message.text}
            </span>
          ))}
        </div>
        <div className="showcase-phone-composer" />
      </div>
    </div>
  )
}
