import type { CSSProperties } from 'react'
import { Sparkles } from 'lucide-react'
import { Text, iconProps } from '@/features/hig/design'
import { useShowcaseContent } from './showcaseContent'

/**
 * AI 助手场景：右侧是用户的问题，左侧 AI 先「正在输入」一小会儿，再逐行吐出回答。
 *
 * 节奏完全交给 CSS（.showcase[data-animate='true'] 下的 keyframes + 每行 --line-index 的 delay）：
 * 打字省略号就放在气泡里面（绝对定位在左上角），1.2s 后淡出、三行回答依次升起；
 * 静态窗口（SSR 首屏、手机卡片）里不打字动画、不显示省略号，直接是完整回答。
 */
export default function AiScene() {
  const content = useShowcaseContent()
  const { question, lines } = content.ai
  return (
    <div className="showcase-msgs showcase-ai">
      <div className="showcase-msg" data-own="true">
        <span className="hig-bubble" data-own="true">
          {question}
        </span>
      </div>
      <div className="showcase-msg showcase-ai-row">
        <span className="hig-avatar showcase-ai-avatar" aria-hidden="true">
          <Sparkles {...iconProps(17)} />
        </span>
        <div className="showcase-ai-main">
          <span className="hig-bubble showcase-ai-bubble">
            <span className="showcase-typing" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {lines.map((line, index) => (
              <span
                key={line}
                className="showcase-ai-line"
                style={{ '--line-index': index } as CSSProperties}
              >
                <i className="showcase-ai-dot" aria-hidden="true" />
                <Text variant="body">{line}</Text>
              </span>
            ))}
          </span>
        </div>
      </div>
    </div>
  )
}
