import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { HTMLAttributes } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { I18nProvider } from '@/i18n/I18nProvider'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import LandingControls from '../LandingControls'

/**
 * happy-dom 里 Motion 的动画不会推进，m.span 换成一个只把 animate.x 记进 data-x 的普通 span：
 * 这里断言的是「滑块要去哪一格」（Motion 拿到的目标），而不是某一帧的 transform。
 */
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>()
  return {
    ...actual,
    m: {
      span: ({
        animate,
        className,
        initial: _initial,
        transition: _transition,
        ...rest
      }: { animate: { x?: number }; initial?: unknown; transition?: unknown } & HTMLAttributes<HTMLSpanElement>) => (
        <span data-x={animate.x ?? 0} className={className} {...rest} />
      ),
    },
  }
})

/**
 * 主题三态切换：高亮块只有一个，Motion 用 spring 把它平移到第几个槽位（每格 36px）。
 * 这里钉住的是行为而不是动画帧——滑块再怎么动，「哪个按钮是选中态」「滑块停在哪个槽位」不能错，
 * 否则动画只是把错误的状态画得很好看。
 */

const mountControls = () => {
  const router = createMemoryRouter([{ path: '/', element: <LandingControls /> }], { initialEntries: ['/'] })
  return render(
    <I18nProvider>
      <RouterProvider router={router} />
    </I18nProvider>,
  )
}

const themeButton = (name: string) => screen.getByRole('button', { name })

/** 高亮块要去哪一格：第 n 个主题 = n × 36px */
const thumbOffset = () => Number(document.querySelector<HTMLElement>('.landing-theme-thumb[aria-hidden="true"]')?.dataset.x)

beforeEach(() => {
  localStorage.clear()
  useSettingsStore.setState({ theme: 'auto', language: 'zh-CN' })
})

describe('LandingControls', () => {
  it('渲染三个主题按钮，aria-pressed 标出当前选中的那个（默认跟随系统）', () => {
    mountControls()
    expect(themeButton('浅色主题')).toHaveAttribute('aria-pressed', 'false')
    expect(themeButton('深色主题')).toHaveAttribute('aria-pressed', 'false')
    expect(themeButton('跟随系统')).toHaveAttribute('aria-pressed', 'true')
    // 高亮块同一时刻只有一块，落在第三个槽位（跟随系统）上
    expect(document.querySelectorAll('.landing-theme-thumb[aria-hidden="true"]')).toHaveLength(1)
    expect(thumbOffset()).toBe(72)
  })

  it('点「深色」→ 写入设置，选中态跟着移动', () => {
    mountControls()
    fireEvent.click(themeButton('深色主题'))
    expect(useSettingsStore.getState().theme).toBe('dark')
    expect(themeButton('深色主题')).toHaveAttribute('aria-pressed', 'true')
    expect(themeButton('跟随系统')).toHaveAttribute('aria-pressed', 'false')
    expect(thumbOffset()).toBe(36)
  })

  it('设置里本来就是浅色时，首帧高亮在「浅色」上', () => {
    useSettingsStore.setState({ theme: 'light' })
    mountControls()
    expect(themeButton('浅色主题')).toHaveAttribute('aria-pressed', 'true')
    expect(themeButton('跟随系统')).toHaveAttribute('aria-pressed', 'false')
    expect(thumbOffset()).toBe(0)
  })
})
