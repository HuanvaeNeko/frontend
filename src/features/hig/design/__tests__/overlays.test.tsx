import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HigPortalProvider } from '../Portal'
import { Alert, Menu, Sheet, Toaster, showToast } from '..'

function Host({ children }: { children: React.ReactNode }) {
  return <HigPortalProvider>{children}</HigPortalProvider>
}

describe('Alert / Sheet', () => {
  it('Alert：按钮先执行自己的动作再关闭；destructive 标红', () => {
    const onClose = vi.fn()
    const onDelete = vi.fn()
    render(
      <Host>
        <Alert open onClose={onClose} title="删除好友？" message="删除后需要重新添加" actions={[{ label: '取消', style: 'cancel' }, { label: '删除', style: 'destructive', onClick: onDelete }]} />
      </Host>,
    )
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy()
    const remove = screen.getByRole('button', { name: '删除' })
    expect(remove.getAttribute('data-destructive')).toBe('true')
    fireEvent.click(remove)
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '取消' }).getAttribute('data-bold')).toBe('true')
  })

  it('Sheet：标题关联到对话框，Escape 关闭，点遮罩关闭', () => {
    const onClose = vi.fn()
    render(
      <Host>
        <Sheet open onClose={onClose} title="新建群聊" footer={<button type="button">取消</button>}>
          <input aria-label="群名" />
        </Sheet>
      </Host>,
    )
    const dialog = screen.getByRole('dialog')
    const titleId = dialog.getAttribute('aria-labelledby')
    expect(titleId && document.getElementById(titleId)?.textContent).toBe('新建群聊')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    // 遮罩只在 mousedown 落在自己身上时才算「点到外面」
    fireEvent.mouseDown(dialog.parentElement as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('Menu', () => {
  beforeEach(() => {
    // 菜单用 fixed 定位，需要触发器的位置
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 10, bottom: 50, left: 100, right: 140, width: 40, height: 40, x: 100, y: 10, toJSON: () => ({}) } as DOMRect)
  })
  afterEach(() => vi.restoreAllMocks())

  it('点触发器打开，选项带 role=menuitem，点选后回调并关闭', () => {
    const onSelect = vi.fn()
    render(
      <Host>
        <Menu items={[{ id: 'profile', label: '个人资料' }, { id: 'logout', label: '退出登录', destructive: true, separatorBefore: true }]} onSelect={onSelect}>
          {({ toggle, triggerProps }) => (
            <button type="button" {...triggerProps} onClick={toggle}>
              头像
            </button>
          )}
        </Menu>
      </Host>,
    )
    const trigger = screen.getByRole('button', { name: '头像' })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const logout = screen.getByRole('menuitem', { name: '退出登录' })
    expect(logout.getAttribute('data-destructive')).toBe('true')
    expect(document.querySelectorAll('.hig-menu-separator')).toHaveLength(1)
    fireEvent.click(logout)
    expect(onSelect).toHaveBeenCalledWith('logout')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('下方放不下时翻到触发器上方（聊天窗口底部的消息右键菜单）；放得下仍在下沿 + 6', () => {
    // 触发器贴着视口底部：下沿 500，视口高 600；菜单高 120
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 460, bottom: 500, left: 100, right: 140, width: 40, height: 40, x: 100, y: 460, toJSON: () => ({}) } as DOMRect)
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('hig-menu') ? 120 : 0
      },
    })
    vi.stubGlobal('innerHeight', 600)
    const ui = (name: string) => (
      <Host>
        <Menu items={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]} onSelect={vi.fn()}>
          {({ toggle, triggerProps }) => (
            <button type="button" {...triggerProps} onClick={toggle}>
              {name}
            </button>
          )}
        </Menu>
      </Host>
    )
    const first = render(ui('贴底'))
    fireEvent.click(screen.getByRole('button', { name: '贴底' }))
    expect(screen.getByRole('menu').style.top).toBe('334px')
    first.unmount()

    // 视口够高：保持默认位置（触发器下沿 + 6）
    vi.stubGlobal('innerHeight', 1000)
    render(ui('宽松'))
    fireEvent.click(screen.getByRole('button', { name: '宽松' }))
    expect(screen.getByRole('menu').style.top).toBe('506px')
    vi.unstubAllGlobals()
  })

  it('点菜单外面关闭，不选中任何项', () => {
    const onSelect = vi.fn()
    render(
      <Host>
        <Menu items={[{ id: 'a', label: 'A' }]} onSelect={onSelect}>
          {({ toggle, triggerProps }) => (
            <button type="button" {...triggerProps} onClick={toggle}>
              更多
            </button>
          )}
        </Menu>
        <button type="button">外面</button>
      </Host>,
    )
    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.pointerDown(screen.getByRole('button', { name: '外面' }))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('Toaster', () => {
  it('showToast 之后出现带标题的 toast，点击可关', async () => {
    render(
      <Host>
        <Toaster />
      </Host>,
    )
    expect(document.querySelector('.hig-toasts')).toBeNull()
    const id = showToast({ title: '已发送', body: '稍后送达', tone: 'success' })
    await waitFor(() => expect(screen.getByRole('status')).toBeTruthy())
    expect(screen.getByText('已发送')).toBeTruthy()
    expect(screen.getByText('稍后送达')).toBeTruthy()
    fireEvent.click(screen.getByRole('status'))
    await waitFor(() => expect(document.querySelector('.hig-toast')).toBeNull())
    expect(id).toBeGreaterThan(0)
  })
})
