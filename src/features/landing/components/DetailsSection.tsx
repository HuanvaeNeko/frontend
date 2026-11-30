'use client'

import { Code, FolderOpen, SunMoon, Users } from 'lucide-react'
import { Text, iconProps } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import { SVG_GEOMETRY_SELECTOR, useDrawOnReveal } from './draw'
import { useReduceMotion } from './useReduceMotion'

/** 四张卡片的 key 和图标：文案在 messages.ts 的 landing.details.<key>。 */
const DETAILS = [
  { key: 'groups', Icon: Users },
  { key: 'files', Icon: FolderOpen },
  { key: 'appearance', Icon: SunMoon },
  { key: 'open', Icon: Code },
] as const

/**
 * 「还有这些」：四张紧凑的玻璃卡片，图标滚到视口时用 anime.js 描边画出（useDrawOnReveal）。
 * 描边只针对卡片里的图标：selector 限定了 .landing-detail-icon 下的 SVG 几何元素，不会误伤别的 svg。
 * 减少动态效果时不启用（也不预取 anime.js），图标保持完整描边。
 */
export default function DetailsSection() {
  const { t } = useI18n()
  const reduceMotion = useReduceMotion()
  const { ref } = useDrawOnReveal<HTMLDivElement>({
    selector: `.landing-detail-icon ${SVG_GEOMETRY_SELECTOR}`,
    enabled: !reduceMotion,
    delay: 120,
  })

  return (
    <section className="landing-details" aria-labelledby="landing-details-title">
      <Text as="h2" variant="title1" id="landing-details-title" className="landing-section-title">
        {t('landing.details.title')}
      </Text>
      <div className="landing-detail-grid" ref={ref}>
        {DETAILS.map(({ key, Icon }) => (
          <article key={key} className="hig-glass landing-detail-card">
            <span className="landing-detail-icon">
              <Icon {...iconProps(24)} />
            </span>
            <div className="landing-detail-text">
              <Text variant="title3" as="h3">
                {t(`landing.details.${key}.title`)}
              </Text>
              <Text variant="body" tone="secondary" as="p">
                {t(`landing.details.${key}.description`)}
              </Text>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
