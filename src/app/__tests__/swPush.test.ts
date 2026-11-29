import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { precacheAndRoute } from 'workbox-precaching'

/**
 * Service Worker 推送的兜底文案（载荷没带 body / actions 时）按浏览器语言挑：zh* 中文，其余英文。
 * SW 不 import 页面那套 i18n 字典（理由见 sw.ts 里 PUSH_FALLBACK_TEXT 的注释），所以这里单独钉。
 *
 * sw.ts 顶层就在注册 workbox 路由，workbox 各模块一律换成桩；happy-dom 里 `self` 就是 window，
 * `push` 监听器挂在 window 上，直接派发一个带 data / waitUntil 的事件即可。
 *
 * 用非字面量路径动态 import：sw.ts 在 tsconfig 里被 exclude（它用的是 webworker lib，与 dom lib
 * 冲突），静态 import 会把它拖进 `tsc --noEmit` 的检查范围。
 *
 * 顺带钉住 precache 清单的注入形态与激活行为：构建期 vite-plugin-pwa 已经把
 * self.__WB_MANIFEST 裁成应用外壳（见 src/app/swPrecacheShell.ts），sw.ts 只做最后一道
 * 黑名单过滤；BUILD_VERSION 从外壳里保留的 assets/manifest-<version>.js 推导；activate
 * 里 clients.claim() 让首次访问的页面也能被接管。
 */
vi.mock('workbox-cacheable-response', () => ({ CacheableResponsePlugin: class {} }))
vi.mock('workbox-expiration', () => ({ ExpirationPlugin: class {} }))
vi.mock('workbox-navigation-preload', () => ({ enable: vi.fn() }))
vi.mock('workbox-precaching', () => ({ precacheAndRoute: vi.fn() }))
vi.mock('workbox-routing', () => ({ registerRoute: vi.fn(), setCatchHandler: vi.fn() }))
vi.mock('workbox-strategies', () => ({ CacheFirst: class {}, NetworkOnly: class {}, StaleWhileRevalidate: class {} }))

// 故意声明成 string：字面量路径会让 tsc 顺着 import 把 sw.ts 拖进检查范围
const SW_MODULE: string = '../sw'
const showNotification = vi.fn()

// 模拟构建期注入的清单：外壳里的路由清单 + 入口 chunk，外加一个必须被过滤掉的 version.json
const ROUTER_MANIFEST_ENTRY = { url: 'assets/manifest-abc12345.js', revision: null }
const ENTRY_CHUNK_ENTRY = { url: 'assets/entry.client-C_ITTCrX.js', revision: null }
/** sw.ts 在 beforeAll 里 import，而 vitest 会在每个用例开始前重置 mock 的调用记录，所以要在这里把调用参数存下来 */
let precacheArgs: unknown[][] = []

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  Object.defineProperty(window, 'registration', { value: { showNotification }, configurable: true })
  Object.defineProperty(window, '__WB_MANIFEST', {
    value: [ROUTER_MANIFEST_ENTRY, { url: 'version.json', revision: 'deadbeef' }, ENTRY_CHUNK_ENTRY],
    configurable: true,
  })
  await import(/* @vite-ignore */ SW_MODULE)
  precacheArgs = [...vi.mocked(precacheAndRoute).mock.calls]
})

afterAll(() => {
  Reflect.deleteProperty(window, 'registration')
  Reflect.deleteProperty(window, '__WB_MANIFEST')
  vi.restoreAllMocks()
})

beforeEach(() => showNotification.mockClear())

function push(payload: Record<string, unknown>) {
  const event = Object.assign(new Event('push'), { data: { json: () => payload }, waitUntil: vi.fn() })
  window.dispatchEvent(event)
  expect(showNotification).toHaveBeenCalledTimes(1)
  const [title, options] = showNotification.mock.calls[0] as [string, { body: string; actions: { action: string; title: string }[] }]
  return { title, body: options.body, actions: options.actions.map((a) => `${a.action}:${a.title}`) }
}

describe('SW 推送兜底文案按浏览器语言', () => {
  it('浏览器是中文：兜底是中文（与改动前一致）', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-CN')
    expect(push({})).toEqual({ title: 'Huanvae Chat', body: '您有新消息', actions: ['open:查看', 'dismiss:忽略'] })
  })

  it('浏览器不是中文：兜底是英文', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB')
    expect(push({})).toEqual({ title: 'Huanvae Chat', body: 'You have a new message', actions: ['open:View', 'dismiss:Dismiss'] })
  })

  it('载荷自带 title / body / actions 时以载荷为准，兜底不抢', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    const actions = [{ action: 'reply', title: '回复' }]
    expect(push({ title: '张三', body: '在吗', actions })).toEqual({ title: '张三', body: '在吗', actions: ['reply:回复'] })
  })
})

describe('SW precache 清单与构建版本', () => {
  it('precacheAndRoute 拿到的是注入清单去掉 version.json / manifest.json 之后的条目（顺序不变）', () => {
    expect(precacheArgs).toHaveLength(1)
    expect(precacheArgs[0]).toEqual([[ROUTER_MANIFEST_ENTRY, ENTRY_CHUNK_ENTRY]])
  })

  it('GET_VERSION 回路由清单文件名里的 version，页面靠它判断 SW 是否同一次构建', () => {
    const postMessage = vi.fn()
    window.dispatchEvent(Object.assign(new Event('message'), { data: { type: 'GET_VERSION' }, ports: [{ postMessage }] }))
    expect(postMessage).toHaveBeenCalledWith({ version: 'abc12345' })
  })

  it('SKIP_WAITING 消息调用 self.skipWaiting（ServiceWorkerUpdater 静默更新用）', () => {
    const skipWaiting = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window, 'skipWaiting', { value: skipWaiting, configurable: true })
    window.dispatchEvent(Object.assign(new Event('message'), { data: { type: 'SKIP_WAITING' } }))
    expect(skipWaiting).toHaveBeenCalledTimes(1)
    Reflect.deleteProperty(window, 'skipWaiting')
  })
})

describe('SW 激活后接管已打开的页面', () => {
  it('activate 事件里把 clients.claim() 交给 waitUntil：首次访问的首页也能受控', async () => {
    const claim = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window, 'clients', { value: { claim }, configurable: true })
    const waitUntil = vi.fn()
    window.dispatchEvent(Object.assign(new Event('activate'), { waitUntil }))
    expect(claim).toHaveBeenCalledTimes(1)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    await waitUntil.mock.calls[0][0]
    Reflect.deleteProperty(window, 'clients')
  })
})
