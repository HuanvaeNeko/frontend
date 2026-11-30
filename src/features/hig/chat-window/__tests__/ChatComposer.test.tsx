import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { i18nFactory } from './chatMocks'
import { renderHig } from './testUtils'

vi.mock('@/i18n/I18nProvider', () => i18nFactory())

import { ChatComposer } from '../ChatComposer'

function renderComposer(overrides: Partial<Parameters<typeof ChatComposer>[0]> = {}) {
  const onSendText = vi.fn(async () => true)
  const onSendFiles = vi.fn()
  const utils = renderHig(
    <ChatComposer wsConnected sending={false} uploadProgress={null} onSendText={onSendText} onSendFiles={onSendFiles} {...overrides} />,
  )
  const input = screen.getByTestId('composer-input') as HTMLTextAreaElement
  return { ...utils, input, onSendText, onSendFiles }
}

describe('ChatComposer 发送', () => {

  it('Enter 发送并清空输入框', async () => {
    const { input, onSendText } = renderComposer()
    fireEvent.change(input, { target: { value: '  你好  ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(onSendText).toHaveBeenCalledWith('你好'))
    await waitFor(() => expect(input.value).toBe(''))
  })

  it('Shift+Enter 不发送', () => {
    const { input, onSendText } = renderComposer()
    fireEvent.change(input, { target: { value: '第一行' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    expect(onSendText).not.toHaveBeenCalled()
    expect(input.value).toBe('第一行')
  })

  it('输入法组合期间的 Enter 不发送，compositionend 之后的 Enter 才发送', async () => {
    const { input, onSendText } = renderComposer()
    fireEvent.change(input, { target: { value: 'nihao' } })
    fireEvent.compositionStart(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSendText).not.toHaveBeenCalled()
    // 有些浏览器在 compositionend 之前就已经把 isComposing 置回 false，再按一次 Enter 仍是选词
    fireEvent.compositionEnd(input)
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(onSendText).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(onSendText).toHaveBeenCalledTimes(1))
  })

  it('空内容不能发送；为空时发送按钮禁用', () => {
    renderComposer()
    expect(screen.getByTestId('send-button')).toBeDisabled()
    expect(screen.queryByTestId('composer-offline')).toBeNull()
  })

  it('未连接时显示提示、按钮禁用、Enter 不发送', () => {
    const { input, onSendText } = renderComposer({ wsConnected: false })
    expect(screen.getByTestId('composer-offline')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '在吗' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSendText).not.toHaveBeenCalled()
    expect(screen.getByTestId('send-button')).toBeDisabled()
  })

  it('发送中按钮禁用、Enter 不发送', () => {
    const { input, onSendText } = renderComposer({ sending: true })
    fireEvent.change(input, { target: { value: '在吗' } })
    expect(screen.getByTestId('send-button')).toBeDisabled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSendText).not.toHaveBeenCalled()
  })

  it('点发送按钮也能发；onSendText 返回 false（失败）时保留输入内容', async () => {
    const onSendText = vi.fn(async () => false)
    const { input } = renderComposer({ onSendText })
    fireEvent.change(input, { target: { value: '保留我' } })
    expect(screen.getByTestId('send-button')).toBeEnabled()
    fireEvent.click(screen.getByTestId('send-button'))
    await waitFor(() => expect(onSendText).toHaveBeenCalledWith('保留我'))
    expect(input.value).toBe('保留我')
  })

  it('上传中显示进度条', () => {
    renderComposer({ uploadProgress: 42 })
    expect(screen.getByTestId('upload-progress')).toHaveTextContent('上传中 42%')
  })
})

describe('ChatComposer 表情与附件', () => {

  it('表情面板：打开后点一个表情插到光标处', async () => {
    const { input } = renderComposer()
    fireEvent.change(input, { target: { value: 'ab' } })
    input.focus()
    input.setSelectionRange(1, 1)
    fireEvent.click(screen.getByTestId('emoji-button'))
    const items = await screen.findAllByTestId('emoji-item')
    expect(items.length).toBeGreaterThan(20)
    fireEvent.click(items[0])
    await waitFor(() => expect(input.value).toBe(`a${items[0].textContent}b`))
  })

  it('附件菜单三项各对应一个带 accept 的多选 input；选中文件后交给 onSendFiles', async () => {
    const { onSendFiles } = renderComposer()
    expect(screen.getByTestId('attach-image-input')).toHaveAttribute('accept', 'image/*')
    expect(screen.getByTestId('attach-video-input')).toHaveAttribute('accept', 'video/*')
    expect(screen.getByTestId('attach-file-input')).not.toHaveAttribute('accept')
    for (const id of ['attach-image-input', 'attach-video-input', 'attach-file-input']) {
      expect(screen.getByTestId(id)).toHaveAttribute('multiple')
    }

    // 菜单项的职责只是触发对应 input 的 click；点一项后菜单会关闭，再点要重新打开
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click')
    fireEvent.click(screen.getByTestId('attach-button'))
    fireEvent.click(await screen.findByTestId('attach-image'))
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(clickSpy.mock.instances[0]).toBe(screen.getByTestId('attach-image-input'))

    fireEvent.click(screen.getByTestId('attach-button'))
    fireEvent.click(await screen.findByTestId('attach-file'))
    expect(clickSpy).toHaveBeenCalledTimes(2)
    expect(clickSpy.mock.instances[1]).toBe(screen.getByTestId('attach-file-input'))
    clickSpy.mockRestore()

    const file = new File(['x'], 'photo.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('attach-image-input'), { target: { files: [file] } })
    expect(onSendFiles).toHaveBeenCalledWith([file])
  })

  it('粘贴图片直接当附件发送', () => {
    const { input, onSendFiles } = renderComposer()
    const file = new File(['x'], 'clipboard.png', { type: 'image/png' })
    fireEvent.paste(input, { clipboardData: { files: [file], getData: () => '' } })
    expect(onSendFiles).toHaveBeenCalledWith([file])
  })
})
