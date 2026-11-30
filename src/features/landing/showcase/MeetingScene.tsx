import type { CSSProperties } from 'react'
import { Mic, MicOff, MonitorUp, PhoneOff, Video } from 'lucide-react'
import { Avatar, LiquidGlass, Text, iconProps } from '@/features/hig/design'
import { useShowcaseContent } from './showcaseContent'

/**
 * 视频会议场景：2×2 的成员格子，底下一条玻璃控制栏。
 *
 * 「正在说话」的高亮环：静态模式（SSR、卡片里）只给 speaking 的那一格；带 data-animate 的窗口里
 * 四格按 1.4s 一轮轮流亮，纯 CSS（animation-delay 按格子下标错开），不占 JS。
 * 这里只是产品截图，所以成员格子和控制按钮都是不可点的 span。
 */
export default function MeetingScene() {
  const content = useShowcaseContent()
  const { participants, duration } = content.meeting
  return (
    <div className="showcase-meeting">
      <div className="showcase-meeting-grid">
        {participants.map((participant, index) => (
          <div
            key={participant.name}
            className="showcase-tile"
            data-speaking={participant.speaking ? 'true' : undefined}
            style={{ '--tile-index': index } as CSSProperties}
          >
            <span className="showcase-tile-ring" aria-hidden="true" />
            <Avatar name={participant.name} size={52} />
            <span className="showcase-tile-label">
              {participant.muted ? <MicOff size={12} strokeWidth={2} aria-hidden /> : <Mic size={12} strokeWidth={2} aria-hidden />}
              <Text variant="caption">{participant.name}</Text>
            </span>
          </div>
        ))}
      </div>
      <LiquidGlass className="showcase-meeting-bar" lens>
        <span className="showcase-meeting-btn" data-muted="true">
          <Mic {...iconProps(17)} />
        </span>
        <span className="showcase-meeting-btn">
          <Video {...iconProps(17)} />
        </span>
        <span className="showcase-meeting-btn">
          <MonitorUp {...iconProps(17)} />
        </span>
        <Text variant="caption" tone="secondary" className="showcase-meeting-duration">
          {duration}
        </Text>
        <span className="showcase-meeting-btn" data-destructive="true">
          <PhoneOff {...iconProps(17)} />
        </span>
      </LiquidGlass>
    </div>
  )
}
