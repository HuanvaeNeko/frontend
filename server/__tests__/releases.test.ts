import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fallbackRelease } from '../../src/lib/releases/fallback'
import { getLatestRelease, resetReleaseCache } from '../releases'

const ok = () =>
  Promise.resolve(
    new Response(
      JSON.stringify({ tag_name: 'v9.9.9', assets: [{ name: 'Huanvae-Chat-App_9.9.9_x64-setup.exe', browser_download_url: 'https://github.com/x/setup.exe', size: 1 }] }),
      { status: 200 },
    ),
  )

describe('getLatestRelease：服务端拿版本信息，拿不到就退', () => {
  beforeEach(() => {
    resetReleaseCache()
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('GitHub 正常：返回 github 来源，并缓存（第二次不再请求）', async () => {
    vi.mocked(fetch).mockImplementation(ok)
    const first = await getLatestRelease()
    expect(first.version).toBe('9.9.9')
    expect(first.source).toBe('github')
    await getLatestRelease()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('并发请求共用同一次拉取', async () => {
    vi.mocked(fetch).mockImplementation(ok)
    const [a, b] = await Promise.all([getLatestRelease(), getLatestRelease()])
    expect(a).toBe(b)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('GitHub 挂了、有缓存：缓存过期后返回上次成功的结果，标成 cache', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.mocked(fetch).mockImplementationOnce(ok)
    await getLatestRelease()
    vi.setSystemTime(Date.now() + 11 * 60 * 1000)
    vi.mocked(fetch).mockImplementation(() => Promise.resolve(new Response('nope', { status: 503 })))
    const stale = await getLatestRelease()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(stale.version).toBe('9.9.9')
    expect(stale.source).toBe('cache')
    vi.useRealTimers()
  })

  it('GitHub 挂了、没缓存：用仓库里的快照', async () => {
    vi.mocked(fetch).mockImplementation(() => Promise.reject(new Error('ECONNRESET')))
    const release = await getLatestRelease()
    expect(release.source).toBe('fallback')
    expect(release.version).toBe(fallbackRelease().version)
    expect(release.assets.length).toBeGreaterThan(0)
  })
})
