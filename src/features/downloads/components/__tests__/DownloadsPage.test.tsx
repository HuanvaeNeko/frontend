import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { I18nProvider } from '@/i18n/I18nProvider'
import type { AppLocale } from '@/i18n/messages'
import { fallbackRelease } from '@/lib/releases/fallback'
import { MIRROR_STORAGE_KEY } from '@/lib/releases/mirrors'
import type { DetectedPlatform, LatestRelease } from '@/lib/releases/types'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toDataURL } from 'qrcode'
import DownloadsPage from '../DownloadsPage'

const DOWNLOAD_ROOT = 'https://github.com/huanwei520/Huanvae-Chat-App/releases/download/v1.1.55'
const EXE_URL = `${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_x64-setup.exe`
const APPIMAGE_URL = `${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_amd64.AppImage`
const APK_URL = `${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_android.apk`
const accelerated = (url: string) => `https://ghfast.top/${url}`
const EXE_DIGEST = 'sha256:d23da43c25f133c8478e16976735df6257c23ebe738a26a82e727d3759ff5950'

type LoaderData = { release: LatestRelease; platform: DetectedPlatform }
let loaderData: LoaderData = { release: fallbackRelease(), platform: 'windows' }

// 页面只从 loader 拿数据；这里按每个用例塞不同的 release / platform
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useLoaderData: () => loaderData,
}))

// 二维码库是动态 import 的，这里把它换成立即出图的桩
vi.mock('qrcode', () => ({ toDataURL: vi.fn(async () => 'data:image/png;base64,xxx') }))

const githubRelease = (): LatestRelease => ({ ...fallbackRelease(), source: 'github' })

function renderPage(options: { locale?: AppLocale; release?: LatestRelease; platform?: DetectedPlatform } = {}) {
  const locale = options.locale ?? 'zh-CN'
  loaderData = { release: options.release ?? githubRelease(), platform: options.platform ?? 'windows' }
  // I18nProvider 挂载后以 settingsStore 的语言为准（auto 会按 navigator.language 算），先钉成目标语言
  useSettingsStore.setState({ language: locale })
  return render(
    <MemoryRouter initialEntries={['/downloads']}>
      <I18nProvider initialLocale={locale}>
        <DownloadsPage />
      </I18nProvider>
    </MemoryRouter>,
  )
}

function renderStatic(locale: AppLocale = 'zh-CN') {
  loaderData = { release: githubRelease(), platform: 'windows' }
  useSettingsStore.setState({ language: locale })
  return renderToString(
    <MemoryRouter>
      <I18nProvider initialLocale={locale}>
        <DownloadsPage />
      </I18nProvider>
    </MemoryRouter>,
  )
}

function mockClipboard() {
  const writeText = vi.fn(async () => undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  return writeText
}

const downloadLink = (name = '下载') => screen.getByRole('link', { name })

beforeEach(() => {
  localStorage.clear()
  useSettingsStore.setState({ language: 'auto' })
  vi.mocked(toDataURL).mockClear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('DownloadsPage · 服务端渲染', () => {
  it('SSR 输出就带推荐安装包的镜像链接、版本号和本地化日期，且不输出 data-theme', () => {
    const html = renderStatic()
    expect(html).toContain(`href="${accelerated(EXE_URL)}"`)
    expect(html).toContain('Huanvae-Chat-App_1.1.55_x64-setup.exe')
    expect(html).toContain('当前版本 1.1.55，发布于 2026年10月20日。')
    expect(html).toContain('role="tablist"')
    expect(html).toContain('aria-label="平台"')
    // 主题等挂载后由 DownloadsRoot 决定，服务端不猜
    expect(html).not.toContain('data-theme=')
    expect(html).not.toContain('qrcode')
  })

  it('英文 SSR 走 GitHub 直连', () => {
    const html = renderStatic('en-US')
    expect(html).toContain(`href="${EXE_URL}"`)
    expect(html).toContain('Current version 1.1.55, released Oct 20, 2026.')
  })
})

describe('DownloadsPage · 默认标签页', () => {
  it.each([
    ['windows', 'Windows'],
    ['mac', 'macOS'],
    ['linux', 'Linux'],
    ['android', 'Android'],
    ['ios', '网页版 / iOS'],
    ['unknown', 'Windows'],
  ] as const)('loader 探测到 %s 时选中「%s」', (platform, label) => {
    renderPage({ platform })
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(label)
    expect(screen.getAllByRole('tab')).toHaveLength(5)
  })

  it('macOS 标签页推荐 aarch64 dmg 并写明只有 Apple 芯片版本', () => {
    renderPage({ platform: 'mac' })
    expect(downloadLink()).toHaveAttribute('href', accelerated(`${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_aarch64.dmg`))
    expect(screen.getByText(/目前只提供 Apple 芯片/)).toBeInTheDocument()
  })

  it('方向键在标签行里循环切换并移动焦点', () => {
    renderPage()
    const first = screen.getByRole('tab', { selected: true })
    expect(first).toHaveTextContent('Windows')
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    const second = screen.getByRole('tab', { selected: true })
    expect(second).toHaveTextContent('macOS')
    expect(second).toHaveFocus()
    fireEvent.keyDown(second, { key: 'End' })
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('网页版 / iOS')
    fireEvent.keyDown(screen.getByRole('tab', { selected: true }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Windows')
    fireEvent.keyDown(screen.getByRole('tab', { selected: true }), { key: 'Home' })
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Windows')
    // 面板通过 aria-labelledby 指向当前标签
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', screen.getByRole('tab', { selected: true }).id)
  })
})

describe('DownloadsPage · 下载源', () => {
  it('切换下载源会改写所有下载链接并写入 localStorage', () => {
    renderPage({ platform: 'linux' })
    expect(downloadLink()).toHaveAttribute('href', accelerated(APPIMAGE_URL))
    expect(screen.getByRole('link', { name: /Huanvae-Chat-App_1\.1\.55_amd64\.deb/ })).toHaveAttribute(
      'href',
      accelerated(`${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_amd64.deb`),
    )
    expect(localStorage.getItem(MIRROR_STORAGE_KEY)).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'GitHub 直连' }))
    expect(downloadLink()).toHaveAttribute('href', APPIMAGE_URL)
    expect(screen.getByRole('link', { name: /Huanvae-Chat-App_1\.1\.55_amd64\.deb/ })).toHaveAttribute(
      'href',
      `${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_amd64.deb`,
    )
    expect(localStorage.getItem(MIRROR_STORAGE_KEY)).toBe('direct')
    expect(screen.getByRole('radio', { name: 'GitHub 直连' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('radio', { name: '国内加速（ghfast.top）' }))
    expect(downloadLink()).toHaveAttribute('href', accelerated(APPIMAGE_URL))
    expect(localStorage.getItem(MIRROR_STORAGE_KEY)).toBe('accelerated')
  })

  it('中文默认国内加速，英文默认 GitHub 直连', () => {
    const { unmount } = renderPage({ locale: 'zh-CN' })
    expect(downloadLink()).toHaveAttribute('href', accelerated(EXE_URL))
    expect(screen.getByRole('radio', { name: '国内加速（ghfast.top）' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('国内网络打不开 GitHub 时切换到国内加速。')).toBeInTheDocument()
    unmount()

    renderPage({ locale: 'en-US' })
    expect(downloadLink('Download')).toHaveAttribute('href', EXE_URL)
    expect(screen.getByRole('radio', { name: 'GitHub (direct)' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Windows')
  })

  it('挂载后套用上次保存的下载源', async () => {
    localStorage.setItem(MIRROR_STORAGE_KEY, 'direct')
    renderPage()
    await waitFor(() => expect(downloadLink()).toHaveAttribute('href', EXE_URL))
    expect(screen.getByRole('radio', { name: 'GitHub 直连' })).toHaveAttribute('aria-checked', 'true')
  })

  it('localStorage 里的未知值回退到默认下载源', () => {
    localStorage.setItem(MIRROR_STORAGE_KEY, 'bogus')
    renderPage()
    return waitFor(() => expect(downloadLink()).toHaveAttribute('href', accelerated(EXE_URL)))
  })
})

describe('DownloadsPage · 版本信息提示与重试', () => {
  it('source=cache 显示更新时间提示；重试重新请求 /api/releases/latest 并更新版本', async () => {
    const next = { ...githubRelease(), version: '1.1.56', tag: 'v1.1.56' }
    const fetchMock = vi.fn(async (_input: string) => new Response(JSON.stringify({ success: true, code: 200, data: { release: next } })))
    vi.stubGlobal('fetch', fetchMock)

    renderPage({ release: { ...githubRelease(), source: 'cache' } })
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(/版本信息更新于 .+，可能不是最新。/)
    expect(screen.getByText('当前版本 1.1.55，发布于 2026年10月20日。')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(screen.getByText('当前版本 1.1.56，发布于 2026年10月20日。')).toBeInTheDocument())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/releases/latest')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('重试失败时提示条保留，按钮恢复可点', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string) => {
        throw new Error('network down')
      }),
    )
    renderPage({ release: { ...githubRelease(), source: 'cache' } })
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '重试' })).toBeEnabled())
    expect(screen.getByRole('status')).toHaveTextContent(/版本信息更新于/)
    expect(screen.getByText('当前版本 1.1.55，发布于 2026年10月20日。')).toBeInTheDocument()
  })

  it('接口返回垃圾形状时同样保留提示', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_input: string) => new Response(JSON.stringify({ data: { release: { version: 1 } } }))))
    renderPage({ release: { ...githubRelease(), source: 'cache' } })
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '重试' })).toBeEnabled())
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('source=fallback 显示拿不到版本信息，附 GitHub 发布页链接和重试', () => {
    renderPage({ release: fallbackRelease() })
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('暂时拿不到版本信息。')
    expect(within(status).getByRole('link', { name: '在 GitHub 查看全部发布' })).toHaveAttribute(
      'href',
      'https://github.com/huanwei520/Huanvae-Chat-App/releases/tag/v1.1.55',
    )
    expect(within(status).getByRole('button', { name: '重试' })).toBeInTheDocument()
  })

  it('source=fallback 且 htmlUrl 为空时链接退回 releases 列表页', () => {
    renderPage({ release: { ...fallbackRelease(), htmlUrl: '' } })
    expect(within(screen.getByRole('status')).getByRole('link', { name: '在 GitHub 查看全部发布' })).toHaveAttribute(
      'href',
      'https://github.com/huanwei520/Huanvae-Chat-App/releases',
    )
  })

  it('source=github 时不显示提示条', () => {
    renderPage()
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('DownloadsPage · 校验和与命令', () => {
  it('复制 SHA-256 写入剪贴板的是完整摘要，并短暂显示「已复制」', async () => {
    const writeText = mockClipboard()
    renderPage()
    expect(screen.getByText('d23da43c25f1…')).toBeInTheDocument()
    expect(screen.getByText('d23da43c25f1…')).toHaveAttribute('title', EXE_DIGEST)
    fireEvent.click(screen.getByRole('button', { name: '复制 SHA-256' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(EXE_DIGEST))
    expect(screen.getByRole('button', { name: '复制 SHA-256' })).toHaveTextContent('已复制')
    expect(screen.getByText('9.3 MB')).toBeInTheDocument()
  })

  it('digest 为 null 时不渲染 SHA-256 行', () => {
    const base = githubRelease()
    renderPage({ release: { ...base, assets: base.assets.map((a) => ({ ...a, digest: null })) } })
    expect(screen.queryByText('SHA-256')).toBeNull()
    expect(screen.queryByRole('button', { name: '复制 SHA-256' })).toBeNull()
  })

  it('Linux 标签页列出 AppImage / deb 命令并可整条复制', async () => {
    const writeText = mockClipboard()
    renderPage({ platform: 'linux' })
    const deb = 'sudo apt install ./Huanvae-Chat-App*.deb'
    expect(screen.getByText('终端命令')).toBeInTheDocument()
    expect(screen.getByText('chmod +x Huanvae-Chat-App*.AppImage && ./Huanvae-Chat-App*.AppImage')).toBeInTheDocument()
    expect(screen.getByText(deb)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: `复制 ${deb}` }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(deb))
  })

  it('其他平台没有命令块', () => {
    renderPage({ platform: 'windows' })
    expect(screen.queryByText('终端命令')).toBeNull()
  })
})

describe('DownloadsPage · 网页版与空状态', () => {
  it('网页版标签页的按钮指向 /app/login', () => {
    renderPage({ platform: 'ios' })
    expect(screen.getByRole('link', { name: '打开网页版' })).toHaveAttribute('href', '/app/login')
    expect(screen.getByText('网页版')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '下载' })).toBeNull()
  })

  it('平台没有安装包时显示 downloads.noAssets', () => {
    const base = githubRelease()
    renderPage({ release: { ...base, assets: base.assets.filter((a) => a.name.endsWith('.dmg')) } })
    expect(screen.getByText('这个平台暂时没有安装包。')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '下载' })).toBeNull()
  })

  it('只有 rpm 时退回把 rpm 当推荐包', () => {
    const base = githubRelease()
    renderPage({
      platform: 'linux',
      release: {
        ...base,
        assets: base.assets.map((a) => (a.name.endsWith('.deb') ? { ...a, name: 'Huanvae-Chat-App_1.1.55_amd64.rpm', url: `${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_amd64.rpm` } : a)).filter((a) => !a.name.endsWith('.AppImage')),
      },
    })
    expect(downloadLink()).toHaveAttribute('href', accelerated(`${DOWNLOAD_ROOT}/Huanvae-Chat-App_1.1.55_amd64.rpm`))
  })
})

describe('DownloadsPage · 二维码', () => {
  it('安卓标签页可见时才生成，编码套过镜像的 APK 地址，换源后重新生成', async () => {
    renderPage({ platform: 'android' })
    const mock = vi.mocked(toDataURL)
    await waitFor(() => expect(mock).toHaveBeenCalledTimes(1))
    expect(mock.mock.calls[0]?.[0]).toBe(accelerated(APK_URL))
    expect(mock.mock.calls[0]?.[1]).toMatchObject({ margin: 1, width: 240, color: { dark: '#000', light: '#fff' } })

    const img = await screen.findByRole('img', { name: 'Android 安装包下载二维码' })
    expect(img).toHaveAttribute('src', 'data:image/png;base64,xxx')
    expect(screen.getByText('用手机扫码下载')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'GitHub 直连' }))
    await waitFor(() => expect(mock).toHaveBeenCalledTimes(2))
    expect(mock.mock.calls[1]?.[0]).toBe(APK_URL)
    expect(downloadLink()).toHaveAttribute('href', APK_URL)
  })

  it('不在安卓标签页时不加载 qrcode', () => {
    renderPage({ platform: 'windows' })
    expect(toDataURL).not.toHaveBeenCalled()
    expect(screen.queryByRole('img')).toBeNull()
  })
})

describe('DownloadsPage · 页脚与导航', () => {
  it('有返回首页、发布历史和更新内容链接', () => {
    renderPage()
    expect(screen.getByRole('link', { name: '返回首页' })).toHaveAttribute('href', '/')
    const history = screen.getAllByRole('link', { name: '在 GitHub 查看全部发布' })
    expect(history.some((a) => a.getAttribute('href') === 'https://github.com/huanwei520/Huanvae-Chat-App/releases')).toBe(true)
    expect(screen.getByRole('link', { name: '更新内容' })).toHaveAttribute(
      'href',
      'https://github.com/huanwei520/Huanvae-Chat-App/releases/tag/v1.1.55',
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('下载 Huanvae Chat')
  })
})
