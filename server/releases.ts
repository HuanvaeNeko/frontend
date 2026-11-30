import { RELEASE_API_URL } from '../src/lib/releases/endpoints'
import { fallbackRelease } from '../src/lib/releases/fallback'
import { normalizeGitHubRelease } from '../src/lib/releases/normalize'
import type { LatestRelease } from '../src/lib/releases/types'

/**
 * 服务端拿「最新发布」，带内存缓存。
 *
 * 以前是浏览器自己去请求 api.github.com：国内很多网络连不上，下载页就一直停在「正在获取最新版本」。
 * 现在由源站去拿（源站直连 GitHub 正常），拿不到就退回上一次成功的结果，再不行用仓库里的快照——
 * 页面任何时候都有真实链接可点。
 *
 * 刷新节奏：10 分钟一次。GitHub 未鉴权限额 60 次/小时/ IP，这里最多 6 次；配了 GITHUB_TOKEN 就带上。
 */
const TTL_MS = 10 * 60 * 1000
const FETCH_TIMEOUT_MS = 10_000
const MAX_STALE_MS = 24 * 60 * 60 * 1000

interface CacheEntry {
  value: LatestRelease
  fetchedAt: number
}

let cache: CacheEntry | null = null
let inflight: Promise<LatestRelease> | null = null

async function fetchFromGitHub(now: Date): Promise<LatestRelease> {
  const token = process.env.GITHUB_TOKEN
  const response = await fetch(RELEASE_API_URL, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`GitHub ${response.status}`)
  const release = normalizeGitHubRelease(await response.json(), now)
  if (!release) throw new Error('发布数据为空')
  return release
}

export async function getLatestRelease(): Promise<LatestRelease> {
  const now = new Date()
  if (cache && now.getTime() - cache.fetchedAt < TTL_MS) return cache.value
  if (inflight) return inflight

  inflight = (async () => {
    try {
      const fresh = await fetchFromGitHub(now)
      cache = { value: fresh, fetchedAt: now.getTime() }
      return fresh
    } catch (error) {
      console.warn('[releases] GitHub 拿不到，退回缓存或快照：', error instanceof Error ? error.message : error)
      if (cache && now.getTime() - cache.fetchedAt < MAX_STALE_MS) {
        return { ...cache.value, source: 'cache' }
      }
      return fallbackRelease()
    } finally {
      inflight = null
    }
  })()
  return inflight
}

/** 测试用：清掉内存缓存 */
export function resetReleaseCache(): void {
  cache = null
  inflight = null
}
