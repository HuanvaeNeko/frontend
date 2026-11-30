'use client'

import { ArrowUp, ExternalLink } from 'lucide-react'
import { Text, } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import { RELEASES_URL } from '@/lib/releases/endpoints'

export const GITHUB_REPO_URL = 'https://github.com/huanwei520/Huanvae-Chat-App'

/**
 * 页脚：版权（带年份）· GitHub · 更新日志 · 回到顶部。
 * 「#download」锚点落在页脚上方的下载条容器上（见 LandingPage），这里只需要回到 #top。
 */
export default function LandingFooter({ changelogHref = RELEASES_URL }: { changelogHref?: string }) {
  const { t } = useI18n()
  const year = new Date().getFullYear()

  return (
    <footer className="landing-footer">
      <div className="landing-footer-inner">
        <Text variant="callout" tone="secondary" as="p">
          {t('landing.footer.copyright', { year })}
        </Text>
        <nav className="landing-footer-links">
          <a className="landing-footer-link" href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">
            <Text variant="callout">{t('landing.footer.github')}</Text>
            <ExternalLink size={12} strokeWidth={2} aria-hidden />
          </a>
          <a className="landing-footer-link" href={changelogHref} target="_blank" rel="noreferrer">
            <Text variant="callout">{t('landing.footer.changelog')}</Text>
            <ExternalLink size={12} strokeWidth={2} aria-hidden />
          </a>
          <a className="landing-footer-link" href="#top">
            <Text variant="callout">{t('landing.footer.backToTop')}</Text>
            <ArrowUp size={12} strokeWidth={2} aria-hidden />
          </a>
        </nav>
      </div>
    </footer>
  )
}
