'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { Menu, X } from 'lucide-react'
import { AppLink } from '@/components/common/AppLink'
import { HigPortal, IconButton, LiquidGlass, Text, iconProps } from '@/features/hig/design'
import { useI18n } from '@/i18n/I18nProvider'
import { RELEASES_URL } from '@/lib/releases/endpoints'
import { ROUTES } from '@/lib/routes'
import LandingControls from './LandingControls'
import { useOpenAppHref } from './useOpenAppHref'
import { useReduceMotion } from './useReduceMotion'

/** 与 hig.css 的 --ease-sheet 同曲线；写成四元组是为了满足 Motion 的 Easing 类型 */
const EASE_SHEET: [number, number, number, number] = [0.32, 0.72, 0, 1]

export type LandingNavLink = { id: 'features' | 'download' | 'changelog'; label: string; href: string; external?: boolean }

/** 导航上的三个链接：两个页内锚点 + 更新日志（有 release 就指向那一版，没有就指向 releases 列表）。 */
export function useLandingNavLinks(changelogHref: string): LandingNavLink[] {
  const { t } = useI18n()
  return [
    { id: 'features', label: t('landing.nav.features'), href: '#features' },
    { id: 'download', label: t('landing.nav.download'), href: '#download' },
    { id: 'changelog', label: t('landing.nav.changelog'), href: changelogHref, external: true },
  ]
}

/**
 * 当前停在哪个页内锚点对应的区块上（功能 / 下载），给导航链接画选中态。
 * 用 IntersectionObserver 以 #top 为根，只看「穿过视口中段 20%」的区块——比滚动监听便宜，也不抖。
 */
function useActiveSection(enabled: boolean): 'features' | 'download' | null {
  const [active, setActive] = useState<'features' | 'download' | null>(null)

  useEffect(() => {
    if (!enabled) return
    const scroller = document.querySelector<HTMLElement>('#top')
    const targets = ['features', 'download']
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null)
    if (!scroller || typeof IntersectionObserver === 'undefined' || targets.length === 0) return

    const visible = new Map<string, boolean>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting)
        // 多个同时在中段时优先靠前的：功能在下载上面
        const next = targets.find((el) => visible.get(el.id))?.id ?? null
        setActive((current) => (current === next ? current : (next as 'features' | 'download' | null)))
      },
      { root: scroller, rootMargin: '-40% 0px -40% 0px', threshold: 0 },
    )
    for (const target of targets) observer.observe(target)
    return () => observer.disconnect()
  }, [enabled])

  return active
}

function NavLink({ link, active }: { link: LandingNavLink; active: boolean }) {
  const className = 'landing-nav-link'
  const pill = active ? (
    <m.span
      layoutId="landing-nav-pill"
      className="landing-nav-pill"
      initial={false}
      transition={{ duration: 0.22, ease: EASE_SHEET }}
      aria-hidden="true"
    />
  ) : null
  if (link.external) {
    return (
      <a className={className} href={link.href} target="_blank" rel="noreferrer" data-active={active ? 'true' : undefined}>
        {pill}
        {link.label}
      </a>
    )
  }
  return (
    <a className={className} href={link.href} data-active={active ? 'true' : undefined}>
      {pill}
      {link.label}
    </a>
  )
}

/**
 * 悬浮的玻璃胶囊导航。
 * 桌面：Logo | 链接 | 语言/主题 | 登录 | 打开网页版；手机：Logo + 菜单按钮，菜单是一张玻璃 sheet（role=dialog）。
 * 「打开网页版」的地址看登录态（见 useOpenAppHref），所以它是 <a> 而不是按钮——SSR 也得是个能点的链接。
 */
export default function LandingNav({ changelogHref = RELEASES_URL }: { changelogHref?: string }) {
  const { t } = useI18n()
  const links = useLandingNavLinks(changelogHref)
  const openAppHref = useOpenAppHref()
  const active = useActiveSection(true)
  const reduceMotion = useReduceMotion()
  const [open, setOpen] = useState(false)
  // HigPortal 内部是 createPortal，服务端渲染器不支持：挂载后才把 sheet 的挂载点渲染出来
  // （SSR 和水合首帧本来就没有 sheet，所以两边仍一致）
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const transition = reduceMotion ? { duration: 0 } : { duration: 0.32, ease: EASE_SHEET }

  return (
    <header className="landing-nav">
      <LiquidGlass as="nav" className="landing-nav-capsule" lens>
        <a className="landing-nav-logo" href="#top">
          <span className="landing-nav-mark" aria-hidden="true" />
          <Text variant="headline" as="span">
            Huanvae Chat
          </Text>
        </a>
        <ul className="landing-nav-links">
          {links.map((link) => (
            <li key={link.id}>
              <NavLink link={link} active={active === link.id} />
            </li>
          ))}
        </ul>
        <div className="landing-nav-actions">
          <LandingControls />
          <AppLink href={ROUTES.auth.login} className="hig-btn landing-nav-login">
            {t('landing.nav.login')}
          </AppLink>
          <AppLink href={openAppHref} className="hig-btn hig-pressable" data-style="prominent">
            {t('landing.nav.openApp')}
          </AppLink>
        </div>
        <IconButton label={t('landing.nav.menu')} variant="glass" className="landing-nav-menu-btn" aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu {...iconProps(20)} />
        </IconButton>
      </LiquidGlass>

      {/* 导航胶囊带 backdrop-filter，会成为 fixed 后代的包含块：菜单 sheet 必须 portal 到 .hig 根下的挂载点 */}
      {mounted ? (
      <HigPortal>
      <AnimatePresence>
        {open ? (
          <m.div
            key="overlay"
            className="hig-overlay landing-nav-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            onClick={() => setOpen(false)}
          />
        ) : null}
        {open ? (
          <m.div
            key="sheet"
            className="hig-sheet hig-glass landing-nav-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={t('landing.nav.menu')}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={transition}
          >
            <div className="hig-sheet-header landing-nav-sheet-head">
              <Text variant="headline" as="span">
                Huanvae Chat
              </Text>
              <IconButton label={t('landing.nav.close')} variant="glass" onClick={() => setOpen(false)}>
                <X {...iconProps(20)} />
              </IconButton>
            </div>
            <nav className="hig-sheet-body landing-nav-sheet-links">
              {links.map((link) => (
                <NavLink key={link.id} link={link} active={false} />
              ))}
            </nav>
            <div className="hig-sheet-footer landing-nav-sheet-footer">
              <LandingControls />
              <div className="landing-nav-sheet-ctas">
                <AppLink href={ROUTES.auth.login} className="hig-btn" data-style="gray" data-size="large" onClick={() => setOpen(false)}>
                  {t('landing.nav.login')}
                </AppLink>
                <AppLink href={openAppHref} className="hig-btn hig-pressable" data-style="prominent" data-size="large" onClick={() => setOpen(false)}>
                  {t('landing.nav.openApp')}
                </AppLink>
              </div>
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>
      </HigPortal>
      ) : null}
    </header>
  )
}
