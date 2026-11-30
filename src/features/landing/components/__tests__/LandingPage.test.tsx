import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { renderToString } from 'react-dom/server'
import { I18nProvider } from '@/i18n/I18nProvider'
import { messages } from '@/i18n/messages'
import { fallbackRelease } from '@/lib/releases/fallback'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import LandingPage from '../LandingPage'

/**
 * 整页测试。落地页是服务端渲染的，所以主战场是 renderToString：
 * 关掉 JS（或者 hydration 还没跑）的时候，H1、两个 CTA 的 <a href>、四个场景标题、四张卡片、下载条都必须已经在 HTML 里。
 * 另外钉住：SSR 输出不能带 data-theme（那是挂载后根据 matchMedia 才知道的），挂载后才补上。
 */

const release = fallbackRelease()
const zh = messages['zh-CN']

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return { ...actual, useLoaderData: () => ({ release }) }
})

vi.mock('gsap', () => ({
  default: {
    to: vi.fn(() => ({ kill: vi.fn(), scrollTrigger: { kill: vi.fn() } })),
    registerPlugin: vi.fn(),
  },
}))
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }))

/** p5 画布在测试里跑不起来（也不该跑）：换成一个占位，顺便确认它确实被渲染在首屏里 */
vi.mock('../constellation/ConstellationCanvas', () => ({
  default: ({ className }: { className?: string }) => <div data-testid="constellation" className={className} />,
}))

function renderPage() {
  return renderToString(
    <MemoryRouter>
      <I18nProvider initialLocale="zh-CN">
        <LandingPage />
      </I18nProvider>
    </MemoryRouter>,
  )
}

/** 从 HTML 里挑链接：happy-dom 的 document 能解析，不用再引一个 parser */
function links(html: string): Array<{ href: string; text: string; target: string | null }> {
  const container = document.createElement('div')
  container.innerHTML = html
  return Array.from(container.querySelectorAll('a')).map((a) => ({
    href: a.getAttribute('href') ?? '',
    text: a.textContent ?? '',
    target: a.getAttribute('target'),
  }))
}

beforeEach(() => {
  localStorage.clear()
  useSettingsStore.setState({ theme: 'auto', language: 'zh-CN', animationsEnabled: true })
})

afterEach(() => cleanup())

describe('LandingPage（SSR）', () => {
  const html = renderPage()

  it('H1、首屏段落都是 i18n 文案', () => {
    expect(html).toMatch(/<h1[^>]*id="landing-hero-title"/)
    expect(html).toContain(zh.landing.hero.title)
    expect(html).toContain(zh.landing.hero.description)
    expect(html).toContain(zh.landing.hero.platforms)
  })

  it('两个 CTA 都是真正的 <a href>：打开网页版 → 登录页，下载客户端 → /downloads', () => {
    const all = links(html)
    const openApp = all.find((a) => a.text.includes(zh.landing.hero.openApp))
    const download = all.find((a) => a.text.includes(zh.landing.hero.download))
    expect(openApp?.href).toBe('/app/login')
    expect(download?.href).toBe('/downloads')
    // 导航上也有同样的两个入口
    expect(all.some((a) => a.href === '/app/login')).toBe(true)
  })

  it('版本胶囊带版本号、UTC 日期和更新日志链接', () => {
    expect(html).toContain('1.1.55')
    expect(html).toContain('10月20日')
    const pill = links(html).find((a) => a.text.includes('已发布'))
    expect(pill?.href).toBe(release.htmlUrl)
    expect(pill?.target).toBe('_blank')
  })

  it('四个场景标题、四张「还有这些」卡片都在', () => {
    for (const key of ['chat', 'meeting', 'ai', 'sync'] as const) {
      expect(html).toContain(zh.landing.moments[key].title)
      expect(html).toContain(zh.landing.moments[key].description)
    }
    for (const key of ['groups', 'files', 'appearance', 'open'] as const) {
      expect(html).toContain(zh.landing.details[key].title)
      expect(html).toContain(zh.landing.details[key].description)
    }
    expect(html).toContain(zh.landing.details.title)
    expect(html).toContain(zh.landing.moments.kicker)
  })

  it('下载条带版本号，锚点 #features / #download 存在', () => {
    expect(html).toContain(`Huanvae Chat ${release.version}`)
    expect(html).toContain('id="download"')
    expect(html).toContain('id="features"')
    expect(html).toContain('id="top"')
  })

  it('SSR 输出不带 data-theme / data-reduce-motion（挂载后才知道），但窗口和首屏内容已经画出来', () => {
    expect(html).not.toContain('data-theme=')
    expect(html).not.toContain('data-reduce-motion=')
    expect(html).toContain('data-testid="showcase-window"')
    expect(html).toContain('data-testid="constellation"')
    expect(html).toContain('hig-wallpaper')
    // 首屏内容不能被内联样式藏起来（老页面在 hydration 后会先隐藏再显示）
    expect(html).not.toMatch(/id="landing-hero-title"[^>]*style="[^"]*opacity:\s*0/)
  })

  it('页脚有年份、GitHub 和回到顶部', () => {
    expect(html).toContain(`© ${new Date().getFullYear()} Huanvae Chat`)
    expect(links(html).some((a) => a.href === 'https://github.com/huanwei520/Huanvae-Chat-App')).toBe(true)
    expect(links(html).some((a) => a.href === '#top')).toBe(true)
  })
})

describe('LandingPage（挂载后）', () => {
  it('挂载后 .hig 根补上 data-theme，页面照样完整渲染', async () => {
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: (
            <I18nProvider initialLocale="zh-CN">
              <LandingPage />
            </I18nProvider>
          ),
        },
      ],
      { initialEntries: ['/'] },
    )
    const { container } = render(<RouterProvider router={router} />)
    await screen.findByRole('heading', { level: 1, name: zh.landing.hero.title })
    const root = container.querySelector<HTMLElement>('.hig.landing')
    expect(root).not.toBeNull()
    expect(root?.getAttribute('data-theme')).toBe('light')
    expect(screen.getByText(`Huanvae Chat ${release.version}`)).toBeInTheDocument()
    expect(screen.getAllByTestId('showcase-window').length).toBeGreaterThan(0)
  })
})
