import { beforeEach, describe, expect, it, vi } from 'vitest'
import { themeInitScript } from '../themeInitScript'

const run = () => new Function(themeInitScript)()
const root = () => document.documentElement

beforeEach(() => {
  localStorage.clear()
  root().removeAttribute('style')
  root().classList.remove('dark')
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

describe('themeInitScript', () => {
  it('首次打开（没有落盘设置）跟随系统：系统深色就进深色；正对照：系统浅色不进', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    run()
    expect(root().classList.contains('dark')).toBe(true)
    expect(root().style.colorScheme).toBe('dark')

    root().classList.remove('dark')
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    run()
    expect(root().classList.contains('dark')).toBe(false)
  })
  it('custom + dark：写深色快照，且仍切 .dark', () => {
    localStorage.setItem('app-settings', JSON.stringify({ state: { theme: 'dark' } }))
    localStorage.setItem('huanvae.theme', JSON.stringify({ state: { config: { preset: 'custom', customColors: { primary: '#e11d48' } }, snapshot: { light: { '--primary': '#bc002c' }, dark: { '--primary': '#ff5577', '--white-alpha-90': 'rgba(20, 23, 28, 0.9)' } } } }))
    run()
    expect(root().classList.contains('dark')).toBe(true)
    expect(root().style.getPropertyValue('--primary')).toBe('#ff5577')
    expect(root().style.getPropertyValue('--white-alpha-90')).toBe('rgba(20, 23, 28, 0.9)')
  })
  it('界面动画开关在首帧前就落成 reduce-motion（关了动画的人不该先看到 hero 播一半再定格）', () => {
    run()
    expect(root().classList.contains('reduce-motion')).toBe(false)
    expect(root().style.getPropertyValue('--animation-duration')).toBe('1')

    localStorage.setItem('app-settings', JSON.stringify({ state: { animationsEnabled: false } }))
    run()
    expect(root().classList.contains('reduce-motion')).toBe(true)
    expect(root().style.getPropertyValue('--animation-duration')).toBe('0')

    // 正对照：重新打开动画后 class 要被摘掉，不能只加不减
    localStorage.setItem('app-settings', JSON.stringify({ state: { animationsEnabled: true } }))
    run()
    expect(root().classList.contains('reduce-motion')).toBe(false)
    expect(root().style.getPropertyValue('--animation-duration')).toBe('1')
  })
  it('custom + light：写浅色那份', () => {
    localStorage.setItem('huanvae.theme', JSON.stringify({ state: { config: { preset: 'custom', customColors: { primary: '#e11d48' } }, snapshot: { light: { '--primary': '#bc002c' }, dark: { '--primary': '#ff5577' } } } }))
    run()
    expect(root().style.getPropertyValue('--primary')).toBe('#bc002c')
  })
  it('default 预设：即使落盘里残留快照也一个变量都不写（正对照上面两条）', () => {
    localStorage.setItem('huanvae.theme', JSON.stringify({ state: { config: { preset: 'default', customColors: { primary: '#e11d48' } }, snapshot: { light: { '--primary': '#bc002c' }, dark: {} } } }))
    run()
    expect(root().style.getPropertyValue('--primary')).toBe('')
  })
  it('不是 -- 开头或不是字符串的键被跳过；坏 JSON 不抛', () => {
    localStorage.setItem('huanvae.theme', JSON.stringify({ state: { config: { preset: 'custom', customColors: { primary: '#000000' } }, snapshot: { light: { color: 'red', '--x': 1, '--primary': '#000000' }, dark: {} } } }))
    run()
    expect(root().style.getPropertyValue('--primary')).toBe('#000000')
    expect(root().style.getPropertyValue('color')).toBe('')
    expect(root().style.getPropertyValue('--x')).toBe('')
    localStorage.setItem('huanvae.theme', '{oops')
    expect(() => run()).not.toThrow()
  })
})
