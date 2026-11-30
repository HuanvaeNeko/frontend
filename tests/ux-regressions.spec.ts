import { type BrowserContext, expect, type Page, test } from '@playwright/test'

/**
 * 2026-09-29 端到端体验审计里修掉的问题，逐条钉成回归用例。跑在有状态假后端上
 * （tests/fixtures/fake-backend.ts：alice 主视角、种子世界、`/__test/*` 控制端点）。
 *
 * 每条用例开头 `POST /__test/reset` 把世界还原到种子；登录走真实 BFF（cookie 换 bearer）。
 * 语言显式设为 zh-CN（Playwright 默认 en-US，界面会渲染英文），断言直接写中文。
 * 只在桌面 chromium 项目跑；手机布局那条自己设视口。
 */

const FAKE = process.env.FAKE_BACKEND_URL ?? 'http://127.0.0.1:39473'
const G = {
  hiking: '0199b7a0-4c1e-7d2a-9f3b-1a2b3c4d5e01',
  frontend: '0199b7a0-4c1e-7d2a-9f3b-1a2b3c4d5e02',
} as const

test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })

test.beforeEach(async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', '桌面 chromium 项目专用（手机布局的用例自己设视口）')
  const res = await request.post(`${FAKE}/__test/reset`)
  expect(res.ok(), '假后端 /__test/reset 失败').toBeTruthy()
})

async function loginAs(context: BrowserContext, userId: string) {
  const res = await context.request.post('/api/auth/login', { data: { user_id: userId, password: 'correct-horse' } })
  expect(res.ok(), `${userId} 登录失败`).toBeTruthy()
}

async function fakeSend(body: Record<string, unknown>) {
  const res = await fetch(`${FAKE}/__test/send`, { method: 'POST', body: JSON.stringify(body) })
  expect(res.ok, '/__test/send 失败').toBeTruthy()
}

const list = (page: Page) => page.getByTestId('ui-list-column')
const content = (page: Page) => page.getByTestId('ui-content-column')
/** 会话卡片（名字所在的那一整张卡）的文字 */
const cardText = (page: Page, name: string | RegExp) =>
  list(page).getByText(name).first().locator('xpath=ancestor::*[self::a or self::button or @role="button"][1]').innerText()
const scroller = (page: Page) => content(page).getByTestId('message-scroll-container')
/** 导航轨「消息」上的未读角标 */
const navBadge = (page: Page) => page.getByTestId('ui-rail').getByTestId('badge-chat')

test('会话列表页（没打开任何会话）也收得到 WS：连接时的未读摘要与之后的新消息都更新卡片和角标', async ({ page, context }) => {
  await loginAs(context, 'alice')
  await page.goto('/app/chat')

  // 连接时的 unread_summary：鲍勃 3 条未读、最后一条「晚上一起吃饭吗」
  // HIG 的卡片里未读数排在预览前面，两件事分开看
  await expect.poll(() => cardText(page, '鲍勃')).toContain('晚上一起吃饭吗')
  await expect.poll(() => cardText(page, '鲍勃')).toMatch(/3\s*条未读/)
  const badge = navBadge(page)
  await expect(badge).toContainText(/\d+/)
  const before = Number((await badge.innerText()).match(/\d+/)?.[0])

  await fakeSend({ from: 'carol', to: 'alice', text: '列表页上的新消息' })

  await expect.poll(() => cardText(page, /卡卡/)).toContain('列表页上的新消息')
  await expect.poll(async () => Number((await badge.innerText()).match(/\d+/)?.[0])).toBe(before + 1)
})

test('快速切换会话不串台：上一个会话的历史晚到，也不会写进当前会话的窗口', async ({ page, context }) => {
  await loginAs(context, 'alice')
  // 鲍勃的历史延迟 1.5s（线上 TTFB 1–2s 的量级）
  await page.route('**/api/messages?**friend_id=bob**', async (route) => {
    await new Promise((r) => setTimeout(r, 1500))
    await route.fallback()
  })
  await page.goto('/app/chat')
  await list(page).getByText('鲍勃').first().click()
  await page.waitForTimeout(200)
  await list(page).getByText(/卡卡/).first().click()

  await expect(page).toHaveURL(/\/app\/chat\/f-carol$/)
  await expect(content(page).getByText('那就这么定了，下周三晚上见！').first()).toBeVisible()
  await page.waitForTimeout(2000) // 等鲍勃那页晚到
  await expect(content(page).getByText('晚上一起吃饭吗？🍜')).toHaveCount(0)
})

test('发完消息焦点留在输入框，可以直接接着打；发送失败那条留在气泡里带「重试」，原文不丢', async ({ page, context }) => {
  await loginAs(context, 'alice')
  await page.goto('/app/chat/f-carol')
  const input = content(page).locator('textarea').first()
  await input.click()
  await page.keyboard.type('第一条')
  // 上一条还在发的时候回车是不发的（旧界面也是这个语义），所以等第一条真的发完再发第二条；
  // 机器慢的时候不等它，会把这条用例误判成「失败消息没有重试」。
  const firstSent = page.waitForResponse((r) => r.url().includes('/api/messages') && r.request().method() === 'POST')
  await page.keyboard.press('Enter')
  await expect(content(page).getByText('第一条').first()).toBeVisible()
  await firstSent
  await page.keyboard.type('xyz')
  await expect(input).toHaveValue('xyz')

  await page.route('**/api/messages', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, code: 500, error: '服务器开小差了' }) })
      : route.fallback(),
  )
  await input.fill('')
  await input.click()
  await page.keyboard.type('这条会失败')
  await page.keyboard.press('Enter')
  // 失败的那条留在会话里，标成发送失败并带「重试」；点重试补发成功后标记消失
  await expect(content(page).getByText('这条会失败').first()).toBeVisible()
  const retry = content(page).getByTestId('retry-send')
  await expect(retry).toBeVisible()
  await page.unroute('**/api/messages')
  await retry.click()
  await expect(content(page).getByTestId('retry-send')).toHaveCount(0)
  await expect(content(page).getByText('这条会失败').first()).toBeVisible()
})

test('上翻加载更早的历史不会被拽回底部；读历史时来新消息显示「N 条新消息」而不拽走视口', async ({ page, context }) => {
  await loginAs(context, 'alice')
  await page.goto('/app/chat/f-bob')
  const box = scroller(page)
  await expect(box).toBeVisible()
  const metrics = () => box.evaluate((el) => ({ top: Math.round(el.scrollTop), max: Math.round(el.scrollHeight - el.clientHeight) }))
  await expect.poll(async () => { const m = await metrics(); return m.max - m.top }).toBeLessThan(5)

  const firstUuid = await box.locator('[data-message-uuid]').first().getAttribute('data-message-uuid')
  await box.evaluate((el) => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')) })
  // 更早的一页拼进来了（首条变了）……
  await expect.poll(() => box.locator('[data-message-uuid]').first().getAttribute('data-message-uuid')).not.toBe(firstUuid)
  // ……而原来的首条仍在视口附近，没被拽回底部
  const m = await metrics()
  expect(m.max - m.top, '加载更早后被拽回了底部').toBeGreaterThan(200)
  const anchorOffset = await box.evaluate((el, uuid) => {
    const node = el.querySelector(`[data-message-uuid="${uuid}"]`) as HTMLElement
    return node.getBoundingClientRect().top - el.getBoundingClientRect().top
  }, firstUuid)
  expect(Math.abs(anchorOffset)).toBeLessThan(400)

  const before = await metrics()
  await fakeSend({ from: 'bob', to: 'alice', text: '读历史时来的新消息' })
  await expect(page.getByRole('button', { name: /1 条新消息/ })).toBeVisible()
  expect((await metrics()).top, '读历史时被新消息拽走了').toBe(before.top)
  await page.getByRole('button', { name: /1 条新消息/ }).click()
  await expect.poll(async () => { const x = await metrics(); return x.max - x.top }).toBeLessThan(5)
})

test('群聊里的图片能加载（BFF 透传 /group-file/*）', async ({ page, context }) => {
  await loginAs(context, 'alice')
  const statuses: number[] = []
  page.on('response', (r) => { if (r.url().includes('/group-file/')) statuses.push(r.status()) })
  await page.goto(`/app/chat/g-${G.hiking}`)
  await expect.poll(() => statuses.length).toBeGreaterThan(0)
  expect(statuses.every((s) => s >= 200 && s < 300), `群文件请求：${statuses.join(',')}`).toBeTruthy()
  await expect.poll(() => content(page).locator('img').evaluateAll((imgs) =>
    imgs.filter((i) => (i as HTMLImageElement).currentSrc.includes('/group-file/') && (i as HTMLImageElement).naturalWidth > 0).length,
  )).toBeGreaterThan(0)
})

test('直接打开（书签/新标签）的文件 / 会议 / 资料路由是整页，不在弹窗里，种子内容可见', async ({ page, context }) => {
  await loginAs(context, 'alice')
  for (const [path, marker] of [
    ['/app/files', '会议纪要-0926.txt'],
    ['/app/meeting', '创建房间'],
    ['/app/profile', '爱丽丝'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByTestId('ui-content-column').getByText(marker, { exact: false }).first()).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
})

test('会议、文件页用满内容栏，不被压成窄条', async ({ page, context }) => {
  await loginAs(context, 'alice')
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const path of ['/app/meeting', '/app/files']) {
    await page.goto(path)
    await expect(page.getByTestId('ui-content-column')).toBeVisible()
    // 布局稳定前 boundingBox 可能是 undefined，轮询到量出宽度为止
    await expect.poll(async () => (await page.getByTestId('ui-content-column').boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(900)
  }
})

test('「+ → 添加好友」能真正发出好友申请，并出现在「申请」里', async ({ page, context }) => {
  await loginAs(context, 'alice')
  await page.goto('/app/contacts')
  await page.getByTestId('contacts-add-friend').click()
  await page.getByLabel(/^用户\s*ID$/).fill('judy')
  await page.getByLabel(/验证消息/).fill('前端群里见过～')
  await page.getByRole('button', { name: '发送请求' }).click()
  await expect(page.getByLabel(/^用户\s*ID$/)).toHaveCount(0)
  await page.goto('/app/contacts?tab=requests')
  await expect(content(page).getByText('朱迪').first()).toBeVisible()
})

test('群主打开群管理就能看到待审的入群申请（不必手点刷新）', async ({ page, context }) => {
  await loginAs(context, 'alice')
  await page.goto(`/app/contacts/groups/${G.hiking}`)
  // 群管理页的「入群申请」分区进页面就带着待审列表和数量
  const section = content(page).getByTestId('group-detail-requests')
  await expect(section).toBeVisible()
  await expect(section.getByText(/共\s*2\s*人|2\s*(人|个)/).first()).toBeVisible()
  await expect(section.getByText('弗兰克').first()).toBeVisible()
})

test('发图片后自己的会话预览变成 [图片]；删除消息要二次确认', async ({ page, context }, testInfo) => {
  await loginAs(context, 'alice')
  await page.goto('/app/chat/f-carol')
  // 选完图先出现附件条（能删掉再发），点发送才真正上传
  await content(page).getByTestId('attach-image-input').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    // 1×1 透明 PNG
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'),
  })
  await expect(content(page).getByTestId('composer-attachment-photo.png')).toBeVisible()
  await content(page).getByTestId('send-button').click()
  // 手机布局下会话页不渲染列表：退回列表页看预览，再进会话继续后面的删除流程
  const onPhone = testInfo.project.name === 'mobile'
  if (onPhone) await page.getByTestId('chat-header-back').click()
  await expect.poll(() => cardText(page, /卡卡/)).toContain('[图片]')
  if (onPhone) await list(page).getByTestId('conversation-f-carol').click()

  const input = content(page).locator('textarea').first()
  await input.click()
  await page.keyboard.type('这条等下删掉')
  // 等这条真正落到后端再右键：乐观上屏的那一帧还在被服务端结果替换
  const sent = page.waitForResponse((r) => r.url().includes('/api/messages') && r.request().method() === 'POST')
  await page.keyboard.press('Enter')
  await sent
  await content(page).getByText('这条等下删掉').last().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '删除' }).click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: '取消' }).click()
  await expect(content(page).getByText('这条等下删掉').first()).toBeVisible()
})

test('手机上输入区不溢出、不占掉大半屏', async ({ page, context }) => {
  await loginAs(context, 'alice')
  await page.setViewportSize({ width: 390, height: 664 })
  await page.goto('/app/chat/f-bob')
  const r = await page.locator('textarea').first().evaluate((ta) => {
    const composer = ta.closest('[data-testid="composer"]') as HTMLElement
    const cr = composer.getBoundingClientRect()
    const overflowing = [...composer.querySelectorAll('button')].filter((b) => {
      const br = b.getBoundingClientRect()
      return br.width > 0 && (br.right > cr.right + 1 || br.left < cr.left - 1)
    }).length
    return { overflowing, height: cr.height }
  })
  expect(r.overflowing).toBe(0)
  expect(r.height).toBeLessThanOrEqual(120)
})

test('登录失败出现报错时，登录卡片不跳：标题和输入框都停在原位', async ({ page }) => {
  // 原来报错条插在表单最上面，卡片变高、整页重新垂直居中——标题上窜、输入框下沉
  await page.goto('/app/login')
  const title = page.getByText('输入账号继续访问', { exact: true })
  const userId = page.getByLabel(/^用户\s*ID$/)
  await expect(userId).toBeVisible()
  const titleY = (await title.boundingBox())?.y
  const inputY = (await userId.boundingBox())?.y
  expect(titleY).toBeDefined()

  await userId.fill('alice')
  await page.getByLabel(/^密码$/).fill('wrong-password')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  // 正对照：报错确实出现了（否则「没动」是因为什么都没发生）
  await expect(page.getByText('用户名或密码错误')).toBeVisible()

  expect((await title.boundingBox())?.y).toBeCloseTo(titleY as number, 0)
  expect((await userId.boundingBox())?.y).toBeCloseTo(inputY as number, 0)
})

test('访客（没登录）拿着会议链接能进会：先填名字，加入请求穿过 BFF 以访客身份到达后端，信令连上', async ({ browser, page }) => {
  // 建房要登录：alice 在另一个上下文里建一间
  const host = await browser.newContext()
  await loginAs(host, 'alice')
  const created = await host.request.post('/api/webrtc/rooms', { data: { name: '周会' } })
  expect(created.ok(), '建房失败').toBeTruthy()
  const { room_id: roomId, password } = (await created.json()).data as { room_id: string; password: string }
  await host.close()

  // 访客：同一个浏览器里没有任何会话 cookie
  const joined = new Promise<string>((resolve) => {
    page.on('websocket', (ws) => {
      if (ws.url().includes('/ws/webrtc/rooms/')) ws.on('framereceived', (frame) => resolve(String(frame.payload)))
    })
  })
  await page.goto(`/app/video-meeting?room=${roomId}&pwd=${password}`)

  // 原来：会议页在登录守卫后面，访客直接被送去 /app/login
  await expect(page).toHaveURL(/\/app\/video-meeting/)
  await page.getByLabel('你的名字').fill('路人甲')
  const joinResponse = page.waitForResponse((r) => r.url().includes(`/api/webrtc/rooms/${roomId}/join`))
  await page.getByRole('button', { name: '加入会议' }).click()

  const response = await joinResponse
  expect(response.status()).toBe(200)
  expect((await response.json()).data.user_info).toMatchObject({ nickname: '路人甲', is_authenticated: false })
  expect(await joined).toContain('"type":"joined"')
})

test('卡片消息真的渲染出来（原来只有一句「卡片消息」），预览是 [卡片] 而不是 JSON；点按钮把交互中继到后端', async ({ page, context }) => {
  await loginAs(context, 'alice')
  const card = JSON.stringify({ version: 1, nodes: [
    { type: 'heading', text: '部署审批' },
    { type: 'stat', label: '版本', value: 'v1.1.53' },
    { type: 'button', action_id: 'approve', text: '批准', value: 'v1.1.53', style: 'primary' },
  ] })
  await page.goto('/app/chat')
  await fakeSend({ from: 'bob', to: 'alice', type: 'card', text: card })

  await expect.poll(() => cardText(page, '鲍勃')).toContain('[卡片]')
  await page.goto('/app/chat/f-bob')
  await expect(content(page).getByRole('heading', { name: '部署审批' })).toBeVisible()
  await expect(content(page).getByText('v1.1.53')).toBeVisible()

  await content(page).getByRole('button', { name: '批准' }).click()
  await expect(content(page).getByRole('button', { name: /已执行/ })).toBeVisible()
  const state = (await (await fetch(`${FAKE}/__test/state`)).json()) as { interactions: unknown[] }
  expect(state.interactions).toContainEqual(expect.objectContaining({ action_id: 'approve', user_id: 'alice', value: { value: 'v1.1.53' } }))
})
