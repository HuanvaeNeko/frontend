import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Avatar, Badge, Button, IconButton, LiquidGlass, Row, SearchField, SegmentedControl, TextField, Toggle } from '..'

describe('LiquidGlass', () => {
  it('默认 regular 玻璃，圆角走胶囊；着色和 clear 都用 data 属性标出来', () => {
    // happy-dom 改写含 var() 的行内样式不可靠，所以两种形态各渲染一份，不用 rerender
    const { container } = render(
      <>
        <LiquidGlass data-testid="plain">内容</LiquidGlass>
        <LiquidGlass data-testid="custom" variant="clear" tinted dim radius={18}>
          内容
        </LiquidGlass>
      </>,
    )
    const plain = screen.getByTestId('plain')
    expect(plain.className).toContain('hig-glass')
    expect(plain.getAttribute('data-variant')).toBe('regular')
    expect(plain.getAttribute('data-tinted')).toBeNull()
    expect(plain.style.borderRadius).toBe('var(--r-capsule)')
    const custom = screen.getByTestId('custom')
    expect(custom.getAttribute('data-variant')).toBe('clear')
    expect(custom.getAttribute('data-tinted')).toBe('true')
    expect(custom.className).toContain('hig-glass-dim')
    expect(custom.style.borderRadius).toBe('18px')
    expect(container.querySelector('svg')).toBeNull()
  })
})

describe('LiquidGlass 透镜', () => {
  it('降低透明度时一律不挂透镜（哪怕浏览器支持 url() 滤镜）', () => {
    // 正向路径要真的画位移图（canvas 2d），happy-dom 画不了，这里只验被拦下的那一半；正向效果走浏览器走查。
    const originalSupports = globalThis.CSS?.supports
    Object.defineProperty(globalThis, 'CSS', { configurable: true, writable: true, value: { supports: () => true } })
    try {
      const { container } = render(
        <div className="hig" data-reduce-transparency="true">
          <LiquidGlass lens data-testid="glass">
            内容
          </LiquidGlass>
        </div>,
      )
      expect(container.querySelector('svg')).toBeNull()
      expect(screen.getByTestId('glass').style.backdropFilter).toBe('')
    } finally {
      Object.defineProperty(globalThis, 'CSS', { configurable: true, writable: true, value: originalSupports ? { supports: originalSupports } : undefined })
    }
  })
})

describe('按钮', () => {
  it('实色按钮把样式写进 data-style；玻璃按钮本身就是 .hig-glass', () => {
    render(
      <>
        <Button variant="prominent">发送</Button>
        <Button variant="prominentGlass" size="large" destructive>
          删除
        </Button>
        <Button variant="glass" lens>
          玻璃
        </Button>
      </>,
    )
    const send = screen.getByRole('button', { name: '发送' })
    expect(send.getAttribute('data-style')).toBe('prominent')
    expect(send.className).not.toContain('hig-glass')
    const remove = screen.getByRole('button', { name: '删除' })
    expect(remove.getAttribute('data-destructive')).toBe('true')
    expect(remove.getAttribute('data-size')).toBe('large')
    const glass = screen.getByRole('button', { name: '玻璃' })
    expect(glass.className).toContain('hig-glass')
    expect(glass.getAttribute('data-variant')).toBe('regular')
    expect((glass as HTMLButtonElement).type).toBe('button')
  })

  it('图标按钮必带 aria-label；glass 变体套玻璃', () => {
    const onClick = vi.fn()
    render(
      <IconButton label="更多" variant="glass" onClick={onClick}>
        <span>⋯</span>
      </IconButton>,
    )
    const button = screen.getByRole('button', { name: '更多' })
    expect(button.className).toContain('hig-glass')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('输入', () => {
  it('多行文本框渲染成 textarea', () => {
    render(<TextField multiline aria-label="简介" />)
    expect(screen.getByLabelText('简介').tagName).toBe('TEXTAREA')
  })

  it('搜索框有内容才出现清除按钮，点清除回空串', () => {
    const onChange = vi.fn()
    const { rerender } = render(<SearchField aria-label="搜索" value="" onChange={onChange} />)
    expect(screen.queryByRole('button', { name: '清除' })).toBeNull()
    rerender(<SearchField aria-label="搜索" value="alice" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: '清除' }))
    expect(onChange).toHaveBeenCalledWith('')
  })
})

describe('开关与分段控件', () => {
  it('开关：role=switch，点击翻转并回调', () => {
    const onChange = vi.fn()
    render(<Toggle label="声音" onChange={onChange} />)
    const toggle = screen.getByRole('switch', { name: '声音' })
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('分段控件是 radiogroup，选中项 aria-checked，点别的段回调', () => {
    const onChange = vi.fn()
    render(
      <SegmentedControl
        label="排序"
        value="new"
        onChange={onChange}
        options={[
          { value: 'new', label: '最新' },
          { value: 'hot', label: '最热' },
        ]}
      />,
    )
    const group = screen.getByRole('radiogroup', { name: '排序' })
    expect(group.className).toContain('hig-glass')
    expect(screen.getByRole('radio', { name: '最新' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: '最热' }))
    expect(onChange).toHaveBeenCalledWith('hot')
    // 再点已选中的那一段不该重复回调
    onChange.mockClear()
    fireEvent.click(screen.getByRole('radio', { name: '最新' }))
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('列表、徽标、头像', () => {
  it('导航行默认带箭头并渲染成 a；设置行用彩色方块图标', () => {
    render(
      <>
        <Row title="通知" subtitle="声音、横幅" href="/app/settings/notifications" />
        <Row title="外观" icon={<span>icon</span>} iconColor="#ff9500" accessory={<span>深色</span>} />
      </>,
    )
    const link = screen.getByRole('link', { name: /通知/ })
    expect(link.getAttribute('href')).toBe('/app/settings/notifications')
    expect(link.querySelector('.hig-row-title')?.textContent).toBe('通知')
    expect(link.querySelector('.hig-row-subtitle')?.textContent).toBe('声音、横幅')
    expect(link.querySelector('[aria-hidden="true"]')).toBeTruthy()
    const row = screen.getByText('外观').closest('.hig-row') as HTMLElement
    expect(row.tagName).toBe('DIV')
    expect((row.querySelector('.hig-row-icon') as HTMLElement).style.background).toBe('#ff9500')
    expect(row.querySelector('.hig-row-accessory')?.textContent).toBe('深色')
  })

  it('徽标 0 不显示，超过上限显示 99+，并带读屏文字', () => {
    const { rerender } = render(<Badge count={0} />)
    expect(screen.queryByText('条未读')).toBeNull()
    rerender(<Badge count={120} />)
    expect(screen.getByText('99+')).toBeTruthy()
    expect(screen.getByText(/条未读/)).toBeTruthy()
  })

  it('头像：没图显示名字首字，有图显示 img', () => {
    const { rerender } = render(<Avatar name="爱丽丝" />)
    expect(screen.getByText('爱')).toBeTruthy()
    rerender(<Avatar name="爱丽丝" src="/a.png" />)
    expect(document.querySelector('.hig-avatar img')?.getAttribute('src')).toBe('/a.png')
  })
})
