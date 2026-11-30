import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchSessionResponse, sessionPrefetchScript } from '../sessionPrefetch'

const SLOT = '__hvSessionPrefetch'

function holder() {
  return globalThis as unknown as Record<string, unknown>
}

function putSlot(ageMs = 0, promise: Promise<Response> = Promise.resolve(new Response('{}'))) {
  holder()[SLOT] = { time: Date.now() - ageMs, promise }
}

afterEach(() => {
  delete holder()[SLOT]
  vi.unstubAllGlobals()
})

describe('fetchSessionResponse：复用 HTML 末尾内联脚本发出的那一次 /api/session', () => {
  it('槽位里有预取：拿到的是同一个 Response，自己不发请求；而且只复用一次', async () => {
    const prefetched = Promise.resolve(new Response('{}'))
    putSlot(0, prefetched)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchSessionResponse()).resolves.toBe(await prefetched)
    expect(fetchMock).not.toHaveBeenCalled()
    // 用完即弃：之后的 restoreSession（重连后复查、手动重试）必须真的再问一遍
    expect(holder()[SLOT]).toBeUndefined()

    const fresh = new Response('{}')
    fetchMock.mockResolvedValue(fresh)
    await expect(fetchSessionResponse()).resolves.toBe(fresh)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/session', { credentials: 'same-origin' })
  })

  it('槽位里的预取太旧（比如 bfcache 恢复的页面）：不用，重新问', async () => {
    const stale = Promise.resolve(new Response('{}'))
    putSlot(16_000, stale)
    const fresh = new Response('{}')
    const fetchMock = vi.fn().mockResolvedValue(fresh)
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchSessionResponse()).resolves.toBe(fresh)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(holder()[SLOT]).toBeUndefined()
  })

  it('没有槽位（脚本被拦 / 老页面）：和以前一样直接请求', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)

    await fetchSessionResponse()
    expect(fetchMock).toHaveBeenCalledWith('/api/session', { credentials: 'same-origin' })
  })

  it('内联脚本能跑：发出 /api/session 并把 time + promise 挂到槽位上', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)
    // 脚本里写的是 window；浏览器里 window === globalThis，happy-dom 里不是，这里对齐一下
    vi.stubGlobal('window', globalThis)

    new Function(sessionPrefetchScript)()

    const slot = holder()[SLOT] as { time: number; promise: Promise<Response> }
    expect(slot).toBeTypeOf('object')
    expect(Math.abs(Date.now() - slot.time)).toBeLessThan(1000)
    await expect(slot.promise).resolves.toBeInstanceOf(Response)
    expect(fetchMock).toHaveBeenCalledWith('/api/session', { credentials: 'same-origin' })
  })

  it('内联脚本是静态字面量：只认 /api/session，不带任何运行期数据', () => {
    expect(sessionPrefetchScript).toContain(`g.${SLOT}={time:Date.now(),promise:fetch('/api/session',{credentials:'same-origin'})}`)
    expect(sessionPrefetchScript).not.toMatch(/[?&]/)
  })
})
