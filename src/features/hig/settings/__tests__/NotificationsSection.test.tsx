import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { playSound } from '@/hooks/useSound'
import { useSettingsStore } from '@/features/settings/store/settingsStore'
import { saveCustom } from '@/features/settings/sounds/soundLibrary'
import { stubViewport } from '@/components/shell/__tests__/viewportStub'
import { usePathname } from '@/lib/navigation'
import SettingsPage from '../SettingsPage'

/**
 * 通知页的提示音选择（HIG 版，对齐旧版 SoundSelector）：内置 + 自定义（IndexedDB，这里用 fake-indexeddb 跑真实现），
 * 试听 / 停止 / 删除（行内确认）/ 上传校验；选中的 custom-* 在列表里一定有一行。
 */

vi.mock('@/features/auth/api/auth', () => ({
  authApi: { getDevices: vi.fn().mockResolvedValue({ devices: [], total: 0 }), revokeDevice: vi.fn() },
}))

vi.mock('@/hooks/useSound', () => ({ playSound: vi.fn() }))

/** 捕获 new Audio(...) 的实例，断言 src / play / pause。 */
const audioInstances: FakeAudio[] = []
class FakeAudio {
  src: string
  volume = 1
  play = vi.fn().mockResolvedValue(undefined)
  pause = vi.fn()
  addEventListener = vi.fn()
  constructor(src: string) {
    this.src = src
    audioInstances.push(this)
  }
}

const renderNotifications = () => {
  const router = createMemoryRouter(
    [
      {
        path: '/app/settings/:section',
        element: (
          <>
            <PathProbe />
            <SettingsPage section="notifications" />
          </>
        ),
      },
    ],
    { initialEntries: ['/app/settings/notifications'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

function PathProbe() {
  return <span data-testid="path">{usePathname()}</span>
}

const mp3 = (name: string, bytes = 8) => new File([new Uint8Array(bytes)], name, { type: 'audio/mpeg' })

/** 主页面的「提示音」行副标题也会显示选中项的名字，所以要限定在 Sheet 里找。 */
const rowOf = (within_: ReturnType<typeof within>, name: string) => within_.getByText(name).closest('.hig-row') as HTMLElement

async function openSheet() {
  await fireEvent.click(screen.getByRole('button', { name: /^提示音/ }))
  return screen.findByRole('dialog', { name: '提示音' })
}

beforeEach(() => {
  localStorage.clear()
  stubViewport(1280)
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('Audio', FakeAudio)
  URL.createObjectURL = vi.fn(() => 'blob:mock')
  URL.revokeObjectURL = vi.fn()
  audioInstances.length = 0
  vi.mocked(playSound).mockReset()
  useSettingsStore.getState().resetSettings()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('提示音选择', () => {
  it('Sheet 列出内置 + 自定义提示音，选中项标为「当前提示音」；点「使用」写回 store 并试听', async () => {
    await saveCustom(mp3('bell.mp3'))
    renderNotifications()

    const sheet = await openSheet()
    expect(within(sheet).getByText('水滴（内置）')).toBeInTheDocument()
    expect(within(sheet).getByText('经典（合成音）')).toBeInTheDocument()
    expect(await within(sheet).findByText('bell')).toBeInTheDocument()
    expect(rowOf(within(sheet), '水滴（内置）')).toHaveTextContent('当前提示音')

    await fireEvent.click(within(rowOf(within(sheet), '经典（合成音）')).getByRole('button', { name: '使用' }))

    await waitFor(() => expect(useSettingsStore.getState().notificationSound).toBe('classic'))
    expect(playSound).toHaveBeenCalledWith('message')
    await waitFor(() => expect(rowOf(within(sheet), '经典（合成音）')).toHaveTextContent('当前提示音'))
    expect(rowOf(within(sheet), '水滴（内置）')).not.toHaveTextContent('当前提示音')
  })

  it('上传：类型 / 大小不对在 Sheet 里报错；合法文件进列表并选中', async () => {
    renderNotifications()
    const sheet = await openSheet()
    const input = sheet.querySelector('input[type="file"]') as HTMLInputElement
    expect(input).toHaveAttribute('aria-label', '上传自定义提示音')

    fireEvent.change(input, { target: { files: [new File(['x'], 'a.wav', { type: 'audio/wav' })] } })
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('只支持 MP3（audio/mpeg）')

    fireEvent.change(input, { target: { files: [mp3('big.mp3', 2 * 1024 * 1024 + 1)] } })
    await waitFor(() => expect(within(sheet).getByRole('alert')).toHaveTextContent('文件不能超过 2 MB'))

    fireEvent.change(input, { target: { files: [mp3('chime.mp3')] } })
    const row = (await within(sheet).findByText('chime')).closest('.hig-row') as HTMLElement
    expect(row).toHaveTextContent('当前提示音')
    expect(useSettingsStore.getState().notificationSound).toMatch(/^custom-/)
    expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument()
    expect(input.value).toBe('')
  })

  it('删除自定义提示音需行内确认；删掉的是当前选中项时回落到默认提示音', async () => {
    const saved = await saveCustom(mp3('bell.mp3'))
    useSettingsStore.getState().setSetting('notificationSound', saved.id)
    renderNotifications()
    const sheet = await openSheet()
    expect(await within(sheet).findByText('bell')).toBeInTheDocument()

    await fireEvent.click(within(sheet).getByRole('button', { name: '删除' }))
    await fireEvent.click(within(sheet).getByRole('button', { name: '取消' }))
    expect(within(sheet).getByText('bell')).toBeInTheDocument()

    await fireEvent.click(within(sheet).getByRole('button', { name: '删除' }))
    await fireEvent.click(within(sheet).getByRole('button', { name: '确认' }))

    await waitFor(() => expect(within(sheet).queryByText('bell')).not.toBeInTheDocument())
    expect(useSettingsStore.getState().notificationSound).toBe('water')
  })

  it('试听内置 water：用它的静态文件创建 Audio 播放，再点一次停止', async () => {
    renderNotifications()

    await fireEvent.click(screen.getByRole('button', { name: '试听' }))
    await waitFor(() => expect(audioInstances).toHaveLength(1))
    expect(audioInstances[0].src).toBe('/sounds/water.mp3')
    expect(audioInstances[0].play).toHaveBeenCalledTimes(1)

    await fireEvent.click(screen.getByRole('button', { name: '停止' }))
    expect(audioInstances[0].pause).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '试听' })).toBeInTheDocument()
  })

  it('IndexedDB 不可用：Sheet 提示无法保存自定义；选中的 custom-* 仍有一行对应', async () => {
    vi.stubGlobal('indexedDB', undefined)
    useSettingsStore.getState().setSetting('notificationSound', 'custom-ghost')
    renderNotifications()

    expect(screen.getByRole('button', { name: /^提示音/ })).toHaveTextContent('自定义')

    const sheet = await openSheet()
    expect(within(sheet).getByText('当前浏览器无法保存自定义提示音（隐私模式？）')).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: '上传自定义提示音' })).not.toBeInTheDocument()
    const ghost = within(sheet).getByText('自定义').closest('.hig-row') as HTMLElement
    expect(ghost).toHaveTextContent('当前提示音')
    expect(within(sheet).getByText(/^列表里没有这个文件了/)).toBeInTheDocument()
  })
})
