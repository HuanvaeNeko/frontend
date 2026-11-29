import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import SoundProvider from '../SoundProvider'

/**
 * 终审 M6：`settingsStore` → `SoundManager` 这座桥的完成判定断点。
 *
 * `setNotificationSound(notificationSound)` 那个 effect 是 settingsStore 与
 * SoundManager 之间唯一的提示音接线：用户在设置里选的提示音、开关、音量，全靠
 * 这三个 effect 才会真的传到播放层。终审把它整个掏空后，全量测试依旧全绿——
 * 说明"选中的提示音真的会响"这条完成判定中间断了一环，没有任何用例钉住这座桥。
 *
 * 这三条线原来在 `root.tsx` 的 `SettingsSync` 里；2026-11 首页体积治理把它们连着
 * `SoundProvider` 一起搬到了这里（首页不出声，也不该为了同步音效把
 * `@/hooks/useSound` 拉进首页的 modulepreload）。
 *
 * `setSoundEnabled` / `setSoundVolume` 两条同一个形状、同样零覆盖（不是本期新引入的
 * 缺口，但既然要补就一起补），三条写成 it.each。
 */

const { setSoundEnabled, setSoundVolume, setNotificationSound, warmupSound } = vi.hoisted(() => ({
  setSoundEnabled: vi.fn(),
  setSoundVolume: vi.fn(),
  setNotificationSound: vi.fn(),
  warmupSound: vi.fn(),
}))

vi.mock('@/hooks/useSound', () => ({ setSoundEnabled, setSoundVolume, setNotificationSound, warmupSound }))

interface Case {
  name: string
  apply: () => void
  assert: () => void
}

const cases: Case[] = [
  {
    name: 'notificationSound',
    apply: () => useSettingsStore.setState({ notificationSound: 'gentle-bell' }),
    assert: () => expect(setNotificationSound).toHaveBeenCalledWith('gentle-bell'),
  },
  {
    name: 'soundEnabled',
    apply: () => useSettingsStore.setState({ soundEnabled: false }),
    assert: () => expect(setSoundEnabled).toHaveBeenCalledWith(false),
  },
  {
    name: 'soundVolume',
    apply: () => useSettingsStore.setState({ soundVolume: 0.9 }),
    assert: () => expect(setSoundVolume).toHaveBeenCalledWith(0.9),
  },
]

beforeEach(() => {
  localStorage.clear()
  useSettingsStore.getState().resetSettings()
  vi.clearAllMocks()
})

describe('SoundProvider —— settingsStore 变化必须传到 SoundManager', () => {
  it.each(cases)('settingsStore.$name 变化后，对应的 useSound setter 被以新值调用', ({ apply, assert }) => {
    render(<SoundProvider />)
    act(apply)
    assert()
  })

  it('挂载时也会用当前值同步一次（不是只在变化之后才接线）', () => {
    useSettingsStore.setState({ notificationSound: 'chime', soundEnabled: false, soundVolume: 0.3 })
    render(<SoundProvider />)
    expect(setNotificationSound).toHaveBeenCalledWith('chime')
    expect(setSoundEnabled).toHaveBeenCalledWith(false)
    expect(setSoundVolume).toHaveBeenCalledWith(0.3)
  })

  it('首次点击 / 触摸 / 按键只预热一次音频上下文，监听器随即移除', () => {
    render(<SoundProvider />)
    act(() => {
      document.dispatchEvent(new Event('click'))
    })
    expect(warmupSound).toHaveBeenCalledTimes(1)
    act(() => {
      document.dispatchEvent(new Event('click'))
      document.dispatchEvent(new Event('keydown'))
    })
    expect(warmupSound).toHaveBeenCalledTimes(1)
  })
})
