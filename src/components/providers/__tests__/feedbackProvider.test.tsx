import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '../FeedbackProvider'

vi.mock('@/hooks/useSound', () => ({
  setSoundEnabled: vi.fn(),
  setSoundVolume: vi.fn(),
  setNotificationSound: vi.fn(),
  warmupSound: vi.fn(),
}))

/**
 * FeedbackProvider 是 auth-layout / protected-layout 共用的反馈层：子路由原样渲染，
 * 并且一定要挂着 sonner 的 Toaster——`toast()` 在哪里都能调，但只有挂了容器才看得见。
 */
describe('FeedbackProvider', () => {
  it('渲染子节点，并挂载 sonner 的 Toaster 容器', () => {
    const { getByText, container } = render(
      <FeedbackProvider>
        <div>受保护的内容</div>
      </FeedbackProvider>,
    )
    expect(getByText('受保护的内容')).toBeInTheDocument()
    expect(container.querySelector('section[aria-label^="Notifications"]')).not.toBeNull()
  })
})
