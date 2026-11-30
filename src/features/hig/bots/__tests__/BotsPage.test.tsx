import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { botsApi } from '@/features/bots/api/bots'
import BotsPage from '../BotsPage'

/**
 * 不 mock `@/i18n/I18nProvider` 的话，`useI18n()` 在没有 `<I18nProvider>` 包裹时
 * 落到 context 默认值 `t: (key) => key`——恒等 mock 会让下面断言字面中文
 * （运行中 / 还没有机器人 / 重试）的用例落空。对真实 zhCN 字典做路径查找，
 * 与 src/app/routes/shell/__tests__/bots.test.tsx 同一个写法。
 */
vi.mock('@/i18n/I18nProvider', async () => {
  const { messages } = await import('@/i18n/messages')
  const t = (key: string) => {
    const value = key.split('.').reduce<unknown>((acc, segment) => {
      if (!acc || typeof acc !== 'object') return undefined
      return (acc as Record<string, unknown>)[segment]
    }, messages['zh-CN'] as unknown)
    return typeof value === 'string' ? value : key
  }
  return { useI18n: () => ({ locale: 'zh-CN', t }) }
})

/**
 * /app/bots（HIG 版，src/features/hig/bots/BotsPage.tsx）：从
 * src/app/routes/shell/__tests__/bots.test.tsx 移植。页面本身不依赖路由，直接渲染组件
 * （路由文件 src/app/routes/ui.bots.tsx 只是套了一层 UiShell）；旧版 mock 掉的 EmptyContent
 * 在 HIG 版里不存在，不再需要探针。
 */
const mount = () => {
  cleanup()
  return render(<BotsPage />)
}

describe('/app/bots（HIG 版）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('列出机器人：昵称、@username、运行状态', async () => {
    vi.spyOn(botsApi, 'listMyBots').mockResolvedValue([{ bot_user_id: 'b1', username: 'helper', nickname: '小助手', description: '帮忙', is_active: true, created_at: '2026-09-01T00:00:00Z' }])
    mount()
    expect(await screen.findByText('小助手')).toBeInTheDocument()
    expect(screen.getByText('@helper')).toBeInTheDocument()
    expect(screen.getByText('运行中')).toBeInTheDocument()
    expect(screen.getByTestId('bot-row-b1')).toHaveTextContent('帮忙')
    expect(screen.getByRole('heading', { name: '机器人' })).toBeInTheDocument()
  })

  it('未激活的机器人标「已停用」而不是运行中', async () => {
    vi.spyOn(botsApi, 'listMyBots').mockResolvedValue([{ bot_user_id: 'b2', username: 'idle', nickname: '停用的', description: '', is_active: false, created_at: '2026-09-01T00:00:00Z' }])
    mount()
    expect(await screen.findByText('停用的')).toBeInTheDocument()
    expect(screen.getByText('@idle')).toBeInTheDocument()
    expect(screen.getByText('已停用')).toBeInTheDocument()
    expect(screen.queryByText('运行中')).toBeNull()
  })

  // 分两次 mount：第一次只看空态；第二次（全新实例）让首次请求就失败，看错误态 +
  // 点「重试」后 listMyBots 真的被再次调用（mockClear 之后从 0 数起，恰好数到"第二次"）。
  // HIG 版两次 mount 之间显式 cleanup()：旧版靶子（还没有机器人 / 重试）恰好互不相交才能两棵树并存；
  // 新版多断言了 queryByRole('alert') 为空，不清场会被前一次渲染干扰。
  it('空列表给空态；失败给可重试的错误', async () => {
    const spy = vi.spyOn(botsApi, 'listMyBots').mockResolvedValueOnce([])
    mount()
    expect(await screen.findByText('还没有机器人')).toBeInTheDocument()
    expect(screen.getByTestId('bots-empty')).toBeInTheDocument()

    cleanup()
    spy.mockClear()
    spy.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce([])
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('加载失败')
    expect(screen.getByRole('alert')).toHaveTextContent('boom')

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(spy).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('还没有机器人')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
