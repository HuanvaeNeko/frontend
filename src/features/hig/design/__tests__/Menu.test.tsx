import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HigPortalProvider } from '../Portal'
import { Menu, type MenuProps } from '../Menu'

/**
 * Menu 的碰撞翻转（hig.css 里原来那组 `:has()` + 写死 66px / 78px 的 hack 已经删掉，
 * 位置全由 Menu.tsx 量出来）。happy-dom 不排版，触发器的坐标用 getBoundingClientRect
 * 的 mock 摆，菜单自己的尺寸用 offsetWidth / offsetHeight 的 mock 摆，视口 1024×768。
 */

const VIEWPORT = { width: 1024, height: 768 }
const MENU_WIDTH = 200
const MENU_HEIGHT = 120
let anchorRect = { top: 0, bottom: 0, left: 0, right: 0 }

function rect({ top, bottom, left, right }: { top: number; bottom: number; left: number; right: number }): DOMRect {
  return { top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

beforeEach(() => {
  anchorRect = { top: 100, bottom: 140, left: 100, right: 140 }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('hig-menu-anchor') ? rect(anchorRect) : rect({ top: 0, bottom: 0, left: 0, right: 0 })
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('hig-menu') ? MENU_WIDTH : 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('hig-menu') ? MENU_HEIGHT : 0
    },
  })
  vi.stubGlobal('innerWidth', VIEWPORT.width)
  vi.stubGlobal('innerHeight', VIEWPORT.height)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function openMenu(props: Partial<MenuProps> = {}) {
  const onSelect = vi.fn()
  render(
    <HigPortalProvider>
      <Menu items={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]} onSelect={onSelect} {...props}>
        {({ toggle, triggerProps }) => (
          <button type="button" {...triggerProps} onClick={toggle}>
            触发
          </button>
        )}
      </Menu>
    </HigPortalProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: '触发' }))
  return screen.getByRole('menu')
}

describe('Menu 碰撞翻转', () => {
  it('下方放得下：贴触发器左沿，从下沿 + 6 向下展开（data-side="bottom"）', () => {
    const menu = openMenu()
    expect(menu.dataset.side).toBe('bottom')
    expect(menu.style.top).toBe('146px')
    expect(menu.style.left).toBe('100px')
    expect(menu.style.maxHeight).toBe('')
    expect(menu.style.transform).toBe('')
  })

  it('下方放不下、上方放得下：翻到触发器上方（data-side="top"），底边贴触发器上沿 - 6', () => {
    // 触发器贴着视口底部：下沿 740，下方只剩 22px；上方有 694px
    anchorRect = { top: 700, bottom: 740, left: 100, right: 140 }
    const menu = openMenu()
    expect(menu.dataset.side).toBe('top')
    expect(menu.style.top).toBe('574px')
    expect(menu.style.left).toBe('100px')
  })

  it('贴右边缘：向左夹进视口，右边留 8px', () => {
    anchorRect = { top: 100, bottom: 140, left: 980, right: 1020 }
    const menu = openMenu()
    expect(menu.style.left).toBe('816px')
    expect(menu.dataset.side).toBe('bottom')
  })

  it('贴左边缘（end 对齐）：向右夹进视口，左边留 8px；量到宽度后不再靠 translateX 定位', () => {
    anchorRect = { top: 100, bottom: 140, left: 2, right: 42 }
    const menu = openMenu({ align: 'end' })
    expect(menu.style.left).toBe('8px')
    expect(menu.style.transform).toBe('')
  })

  it('end 对齐、右侧有空间：菜单右沿贴触发器右沿', () => {
    anchorRect = { top: 100, bottom: 140, left: 600, right: 640 }
    const menu = openMenu({ align: 'end' })
    expect(menu.style.left).toBe('440px')
  })

  it('side 强制方向：下方明明放得下也向上', () => {
    anchorRect = { top: 300, bottom: 340, left: 100, right: 140 }
    const menu = openMenu({ side: 'top' })
    expect(menu.dataset.side).toBe('top')
    expect(menu.style.top).toBe('174px')
  })

  it('两边都放不下：留在更宽裕的一侧，并压到可用高度（内部滚动）', () => {
    // 菜单 500 高：下方 422、上方 294，都不够 → 下方更宽裕，留在下方并压到 422
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('hig-menu') ? 500 : 0
      },
    })
    anchorRect = { top: 300, bottom: 340, left: 100, right: 140 }
    const menu = openMenu()
    expect(menu.dataset.side).toBe('bottom')
    expect(menu.style.top).toBe('346px')
    expect(menu.style.maxHeight).toBe('422px')
    expect(menu.style.overflowY).toBe('auto')
  })

  it('强制方向放不下：仍按强制方向展开，压到可用高度', () => {
    anchorRect = { top: 700, bottom: 740, left: 100, right: 140 }
    const menu = openMenu({ side: 'bottom' })
    expect(menu.dataset.side).toBe('bottom')
    expect(menu.style.top).toBe('746px')
    expect(menu.style.maxHeight).toBe('96px')
  })

  it('窗口 resize 后重新定位，菜单保持打开', () => {
    anchorRect = { top: 700, bottom: 740, left: 100, right: 140 }
    const menu = openMenu()
    expect(menu.dataset.side).toBe('top')
    // 触发器挪到了视口上方（布局变了）：resize 一来就重量，翻回下方
    anchorRect = { top: 100, bottom: 140, left: 100, right: 140 }
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    const after = screen.getByRole('menu')
    expect(after).toBe(menu)
    expect(after.dataset.side).toBe('bottom')
    expect(after.style.top).toBe('146px')
  })

  it('方向变化只动位置，不影响选中 / 关闭', () => {
    anchorRect = { top: 700, bottom: 740, left: 100, right: 140 }
    const menu = openMenu()
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(menu.querySelectorAll('.hig-menu-item')[1]).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
