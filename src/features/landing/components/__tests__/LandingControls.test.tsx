import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { I18nProvider } from '@/i18n/I18nProvider'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import LandingControls from '../LandingControls'

/**
 * 主题三态切换：高亮块改由 Motion 的 layoutId 在按钮之间滑动。
 * 这里钉住的是行为而不是动画帧——滑块再怎么动，「哪个按钮是选中态」不能错，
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
    // 高亮块同一时刻只有一块，挂在选中的按钮下面
    expect(document.querySelectorAll('.bg-primary[aria-hidden="true"]')).toHaveLength(1)
  })

  it('点「深色」→ 写入设置，选中态跟着移动', () => {
    mountControls()
    fireEvent.click(themeButton('深色主题'))
    expect(useSettingsStore.getState().theme).toBe('dark')
    expect(themeButton('深色主题')).toHaveAttribute('aria-pressed', 'true')
    expect(themeButton('跟随系统')).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelectorAll('.bg-primary[aria-hidden="true"]')).toHaveLength(1)
  })

  it('设置里本来就是浅色时，首帧高亮在「浅色」上', () => {
    useSettingsStore.setState({ theme: 'light' })
    mountControls()
    expect(themeButton('浅色主题')).toHaveAttribute('aria-pressed', 'true')
    expect(themeButton('跟随系统')).toHaveAttribute('aria-pressed', 'false')
  })
})
