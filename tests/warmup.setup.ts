import { test as setup } from '@playwright/test'

/**
 * 预热：在真正的用例之前把两个服务器的首屏各加载一遍。
 *
 * Playwright 会在同一时刻启动全部 webServer——dev server 刚回 200，production 那条
 * 还在跑 `bun run build`。此时第一个用例去加载 /app/chat，Vite 要按需转译四十来个
 * 模块，和构建抢 CPU：`/api/friends` 回来了、列表却 5s 内渲染不出来。表现是
 * 「整套 e2e 的第一个用例」稳定见红，单跑却 1–2s 通过，每次全量都得再跑一遍。
 * 这里把模块转译、SSR 首次求值这些一次性成本先花掉；chromium / mobile /
 * production 三个项目用 dependencies 等它跑完。要预热的地址来自
 * playwright.config.ts 里 warmup 项目的 metadata（dev 与 production 的 baseURL 不同）。
 */
setup('预热 dev 与 production 两个服务器', async ({ browser }, testInfo) => {
  const urls = (testInfo.project.metadata.warmupUrls as string[] | undefined) ?? []
  setup.setTimeout(180_000)
  for (const url of urls) {
    const page = await browser.newPage()
    await page.goto(url, { waitUntil: 'load' })
    // networkidle 只是为了等模块都转译完；有长连接（WS / 轮询）时等不到也不算失败
    await page.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => {})
    await page.close()
  }
})
