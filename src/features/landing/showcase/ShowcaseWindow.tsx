import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { ArrowUp, Info, MessageCircle, Paperclip, Phone, Search, Settings, Smile, Sparkles, Users, Video } from 'lucide-react'
import { Avatar, Badge, LiquidGlass, Text, iconProps } from '@/features/hig/design'
import AiScene from './AiScene'
import ChatScene from './ChatScene'
import MeetingScene from './MeetingScene'
import { PhoneFrame } from './SyncScene'
import SyncScene from './SyncScene'
import { useShowcaseContent } from './showcaseContent'
import './showcase.css'

/** 与 hig.css 的 --ease-sheet 同曲线；写成四元组是为了满足 Motion 的 Easing 类型 */
const EASE_SHEET: [number, number, number, number] = [0.32, 0.72, 0, 1]

export type ShowcaseScene = 'chat' | 'meeting' | 'ai' | 'sync'
export type ShowcaseVariant = 'hero' | 'card'

export interface ShowcaseWindowProps {
  scene: ShowcaseScene
  /** hero = 首屏右侧的大窗口；card = 手机/平板上步骤卡片里的小窗口。 */
  variant?: ShowcaseVariant
  /** 打开 CSS 侧的循环动画（说话环、AI 打字）。SSR 首帧和 reduced-motion 下自动关闭。 */
  animate?: boolean
  className?: string
}

/**
 * 产品窗口：macOS 风格的外框 + 玻璃侧栏 + 玻璃会话列表 + 实底对话面板 + 悬浮玻璃输入框。
 *
 * - 整个窗口是服务端渲染出来的静态标记（首屏就能看到聊天场景），挂载后靠 data-animate 打开 CSS 动画；
 * - 场景切换用 AnimatePresence 做交叉淡入：出场和入场的场景都 absolute 铺满，不会出现空档；
 * - AnimatePresence 带 initial={false}，所以第一帧不会把 SSR 已经画出来的内容先隐藏再显示。
 * - 窗口只是产品截图，整体 aria-hidden，里面不用可聚焦元素。
 */
export default function ShowcaseWindow({ scene, variant = 'hero', animate = false, className }: ShowcaseWindowProps) {
  const content = useShowcaseContent()
  // data-animate 只在挂载后才打开：SSR 出来的永远是静态窗口。React 不会修正水合时不一致的属性，
  // 所以服务端绝不能先写出 data-animate="true"（客户端想关掉时 React 不会去删它）
  const reduceMotion = useReducedMotion()
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  const live = Boolean(animate) && mounted && !reduceMotion
  const { chatHeader, composerPlaceholder } = content
  const header =
    scene === 'ai'
      ? { name: content.ai.header, status: content.ai.status }
      : scene === 'meeting'
        ? { name: content.meeting.title, status: '' }
        : { name: chatHeader.name, status: scene === 'sync' ? content.sync.status : chatHeader.status }
  const placeholder = scene === 'ai' ? content.ai.composerPlaceholder : composerPlaceholder
  const transition = reduceMotion ? { duration: 0 } : { duration: 0.32, ease: EASE_SHEET }

  return (
    <div
      className={['showcase', className ?? ''].filter(Boolean).join(' ')}
      data-scene={scene}
      data-variant={variant}
      data-animate={live ? 'true' : undefined}
      data-testid="showcase-window"
      aria-hidden="true"
    >
      <div className="showcase-window">
        <div className="showcase-titlebar">
          <span className="showcase-traffic" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <Text variant="caption" tone="secondary" className="showcase-title">
            Huanvae Chat
          </Text>
        </div>
        <div className="showcase-body">
          <LiquidGlass as="nav" className="hig-sidebar-rail showcase-rail" radius="var(--r-sidebar)">
            <span className="hig-sidebar-rail-item" data-selected={scene === 'chat' || scene === 'sync' ? 'true' : undefined}>
              <MessageCircle {...iconProps(24)} />
            </span>
            <span className="hig-sidebar-rail-item" data-selected={scene === 'meeting' ? 'true' : undefined}>
              <Users {...iconProps(24)} />
            </span>
            <span className="hig-sidebar-rail-item" data-selected={scene === 'ai' ? 'true' : undefined}>
              <Sparkles {...iconProps(24)} />
            </span>
            <span className="hig-sidebar-rail-item">
              <Settings {...iconProps(24)} />
            </span>
            <span className="showcase-rail-spacer" />
            <Avatar name={content.me} size={30} />
          </LiquidGlass>
          <LiquidGlass as="aside" className="hig-sidebar showcase-list" radius="var(--r-sidebar)">
            <div className="showcase-list-head">
              <Text variant="title1" as="span">
                {content.listTitle}
              </Text>
              <span className="showcase-search">
                <Search {...iconProps(17)} />
                <Text variant="subheadline" tone="secondary">
                  {content.searchPlaceholder}
                </Text>
              </span>
            </div>
            <div className="hig-sidebar-rows">
              {content.conversations.map((row) => (
                <div
                  key={row.id}
                  className="hig-sidebar-row showcase-row"
                  data-selected={row.id === (scene === 'ai' ? 'ai' : 'group') ? 'true' : undefined}
                >
                  <span className="showcase-row-avatar">
                    <Avatar name={row.name} size={36} />
                    {row.unread ? <Badge count={row.unread} /> : null}
                  </span>
                  <span className="showcase-row-main">
                    <span className="showcase-row-head">
                      <Text variant="headline" className="hig-truncate showcase-row-name">
                        {row.name}
                      </Text>
                      <Text variant="footnote" tone="secondary" className="showcase-row-time">
                        {row.time}
                      </Text>
                    </span>
                    <Text variant="subheadline" tone="secondary" className="hig-truncate">
                      {row.preview}
                    </Text>
                  </span>
                </div>
              ))}
            </div>
          </LiquidGlass>
          <div className="hig-pane showcase-pane">
            <div className="hig-toolbar showcase-pane-head">
              <Avatar name={header.name} size={28} />
              <span className="showcase-pane-title">
                <Text variant="headline" className="hig-truncate">
                  {header.name}
                </Text>
                {header.status ? (
                  <Text variant="caption" tone="secondary" className="hig-truncate">
                    {header.status}
                  </Text>
                ) : null}
              </span>
              <span className="showcase-pane-actions">
                <Phone {...iconProps(17)} />
                <Video {...iconProps(17)} />
                <Info {...iconProps(17)} />
              </span>
            </div>
            <div className="showcase-scenes">
              <AnimatePresence initial={false}>
                <m.div
                  key={scene}
                  className="showcase-scene"
                  initial={{ opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.985 }}
                  transition={transition}
                >
                  {scene === 'chat' ? <ChatScene messages={content.chat} animate={live} /> : null}
                  {scene === 'meeting' ? <MeetingScene /> : null}
                  {scene === 'ai' ? <AiScene /> : null}
                  {scene === 'sync' ? <SyncScene /> : null}
                </m.div>
              </AnimatePresence>
            </div>
            <div className="showcase-composer-wrap">
              <LiquidGlass className="showcase-composer" lens={live}>
                <Paperclip {...iconProps(17)} />
                <Text variant="body" tone="secondary" className="showcase-composer-text hig-truncate">
                  {placeholder}
                </Text>
                <Smile {...iconProps(17)} />
                <span className="hig-icon-btn showcase-send" data-variant="prominent">
                  <ArrowUp {...iconProps(17)} />
                </span>
              </LiquidGlass>
            </div>
          </div>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {scene === 'sync' ? (
          <m.div
            key="phone"
            className="showcase-phone-slot"
            initial={{ opacity: 0, x: 24, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 16, scale: 0.96 }}
            transition={transition}
          >
            <PhoneFrame />
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
