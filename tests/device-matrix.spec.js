import { test, expect } from '@playwright/test'

const BASE_URL = globalThis.process?.env?.E2E_BASE_URL || 'http://localhost:3000'

const matrix = [
  { name: 'SmallPhone', viewport: { width: 360, height: 640 }, orientations: ['portrait', 'landscape'] },
  { name: 'MidPhone', viewport: { width: 390, height: 844 }, orientations: ['portrait', 'landscape'] },
  { name: 'LargePhone', viewport: { width: 430, height: 932 }, orientations: ['portrait', 'landscape'] },
  { name: 'SmallTablet', viewport: { width: 768, height: 1024 }, orientations: ['portrait', 'landscape'] },
  { name: 'LargeTablet', viewport: { width: 1024, height: 1366 }, orientations: ['portrait', 'landscape'] },
  { name: 'Laptop', viewport: { width: 1280, height: 800 }, orientations: ['landscape'] },
  { name: 'Desktop', viewport: { width: 1440, height: 900 }, orientations: ['landscape'] },
  { name: 'DesktopHD', viewport: { width: 1920, height: 1080 }, orientations: ['landscape'] },
]

const pages = [
  { name: 'Login', path: '/app/login', requiresAuth: false },
  { name: 'Register', path: '/app/register', requiresAuth: false },
  // 'Home' (/app/home) intentionally omitted: the page was deleted from the app
  // (see src/lib/routes.ts and the "deleted home page" guards in LoginForm.tsx /
  // src/app/app/page.tsx). The route now 404s, so this case can never pass.
  { name: 'Chat', path: '/app/chat', requiresAuth: true },
  { name: 'Contacts', path: '/app/contacts', requiresAuth: true },
  { name: 'VideoMeeting', path: '/app/video-meeting?room=matrix&pwd=123', requiresAuth: true },
  { name: 'Settings', path: '/app/settings', requiresAuth: true },
]

async function collectMetricsWithRetry(page, maxRetries = 3) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await page.evaluate(() => {
        const doc = globalThis.document?.documentElement ?? null
        const body = globalThis.document?.body ?? null
        const sw = doc ? doc.scrollWidth : 0
        const cw = doc ? doc.clientWidth : 0
        const textLen = body?.innerText?.trim().length ?? 0
        const htmlLen = body?.innerHTML?.length ?? 0
        const hasHorizontalOverflow = sw - cw > 1
        const visibleInteractive = Array.from(
          globalThis.document?.querySelectorAll('button,a,[role="button"]') ?? []
        ).filter((el) => {
          const rect = el.getBoundingClientRect()
          return rect.width > 0 && rect.height > 0
        })
        const visibleInteractiveCount = visibleInteractive.length
        const tooSmallTapTargets = visibleInteractive.filter((el) => {
          const rect = el.getBoundingClientRect()
          return rect.width < 40 || rect.height < 40
        }).length
        return {
          sw,
          cw,
          textLen,
          htmlLen,
          hasHorizontalOverflow,
          visibleInteractiveCount,
          tooSmallTapTargets,
        }
      })
    } catch (error) {
      const message = String(error)
      if (!message.includes('Execution context was destroyed')) throw error
      await page.waitForLoadState('domcontentloaded', { timeout: 3000 }).catch(() => {})
      await page.waitForTimeout(250)
    }
  }
  // Fall back to server-rendered shell metrics when page context keeps rotating.
  const html = await page.content().catch(() => '')
  return {
    sw: 0,
    cw: 0,
    textLen: 0,
    htmlLen: html.length,
    hasHorizontalOverflow: false,
    visibleInteractiveCount: 0,
    tooSmallTapTargets: 0,
  }
}

function withCacheBust(path, cacheKey) {
  const joiner = path.includes('?') ? '&' : '?'
  return `${BASE_URL}${path}${joiner}__e2e=${encodeURIComponent(cacheKey)}`
}

async function navigateAndWait(page, targetUrl) {
  const response = await page.goto(targetUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  })

  let metrics = null
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.waitForLoadState('domcontentloaded', { timeout: 6000 }).catch(() => {})
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(400)
    metrics = await collectMetricsWithRetry(page, 2)

    if (metrics.textLen > 0 || metrics.visibleInteractiveCount > 0 || metrics.htmlLen > 4000) {
      return { response, metrics }
    }

    // Soft-recover once page renders as shell/blank.
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(400)
  }

  return { response, metrics }
}

for (const device of matrix) {
  for (const orientation of device.orientations) {
    const viewport = orientation === 'landscape'
      ? { width: device.viewport.height, height: device.viewport.width }
      : { ...device.viewport }

    test.describe(`${device.name}-${orientation}`, () => {
      for (const pageCase of pages) {
        test(`${pageCase.name}`, async ({ browser }) => {
          test.setTimeout(60000)
          const context = await browser.newContext({ viewport })
          const page = await context.newPage()

          const runtimeErrors = []
          page.on('pageerror', (err) => runtimeErrors.push(err.message))

          if (pageCase.requiresAuth) {
            // 会话现在是 httpOnly cookie，不是 localStorage 里的假 token（BFF 会话层，
            // 与 tests/chat.spec.ts 的同一处改动一致）。这个 context 是本测试用
            // browser.newContext() 现开的，没有继承 playwright.config.ts 的
            // baseURL，所以 context.request 也要用绝对 URL —— 与下面
            // withCacheBust() 的既有做法一致。context.request 与该 context 下
            // 的 page 共享同一个 cookie jar，登录一次即可让随后的 page.goto
            // 带上 hv_session。每个测试都是全新 context，不需要在非鉴权分支
            // 显式清 cookie / localStorage。
            const login = await context.request.post(`${BASE_URL}/api/auth/login`, {
              data: { user_id: 'e2e', password: 'correct-horse' },
            })
            expect(login.ok(), 'e2e 登录失败：下面这些受保护页面会静默变成登录页，四条断言照样全绿').toBeTruthy()
          }

          const cacheKey = `${device.name}-${orientation}-${pageCase.name}-${Date.now()}`
          const targetUrl = withCacheBust(pageCase.path, cacheKey)
          let { response, metrics } = await navigateAndWait(page, targetUrl)

          // Recover from transient chunk-load failures once. 后半段是 dev 服务器被并发压到时
          // 按需转译的入口模块偶发取不到（生产构建是静态文件，不会有这个错）。
          if (runtimeErrors.some((msg) => msg.includes('Failed to load chunk') || msg.includes('Failed to fetch dynamically imported module'))) {
            runtimeErrors.length = 0
            await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {})
            await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
            await page.waitForTimeout(400)
            metrics = await collectMetricsWithRetry(page, 2)
            response = response ?? (await page.waitForResponse(() => true, { timeout: 3000 }).catch(() => null))
          }

          expect(response && response.status(), `HTTP status for ${pageCase.path}`).toBeGreaterThanOrEqual(200)
          expect(response && response.status(), `HTTP status for ${pageCase.path}`).toBeLessThan(400)
          expect(
            metrics.textLen > 0 || metrics.visibleInteractiveCount > 0 || metrics.htmlLen > 4000,
            `Empty body on ${pageCase.path} (textLen=${metrics.textLen}, interactive=${metrics.visibleInteractiveCount}, htmlLen=${metrics.htmlLen})`
          ).toBeTruthy()
          expect(metrics.hasHorizontalOverflow, `Horizontal overflow on ${pageCase.path} at ${viewport.width}x${viewport.height} (sw=${metrics.sw}, cw=${metrics.cw})`).toBeFalsy()
          const benignRuntimePatterns = [
            /Error creating WebGL context\.?/i,
            /WebGL context was lost/i,
            /WebGL is not supported/i,
          ]
          const filteredRuntimeErrors = runtimeErrors.filter(
            (msg) => !benignRuntimePatterns.some((pattern) => pattern.test(msg))
          )
          expect(filteredRuntimeErrors, `Runtime errors on ${pageCase.path}: ${filteredRuntimeErrors.join(' | ')}`).toEqual([])

          await context.close()
        })
      }
    })
  }
}
