import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { i18nFactory } from './chatMocks'
import { makeMessage, renderHig } from './testUtils'

vi.mock('@/i18n/I18nProvider', () => i18nFactory())

import { FileMessageCard } from '../FileMessageCard'
import { classifyUpload, extractUuidFromUrl, isPresignedUrl } from '../fileUtils'

const pdf = makeMessage({
  message_uuid: 'f-pdf',
  message_type: 'file',
  message_content: '2026Q3-项目复盘.pdf',
  filename: '2026Q3-项目复盘.pdf',
  file_size: 2_488_320,
  file_uuid: '11111111-2222-3333-4444-555555555555',
  file_url: 'http://127.0.0.1:9000/files/11111111-2222-3333-4444-555555555555',
})

describe('FileMessageCard', () => {
  it('渲染文件名、大小、下载按钮；点击下载把消息交给 onDownload', () => {
    const onDownload = vi.fn()
    renderHig(<FileMessageCard message={pdf} isOwn={false} onDownload={onDownload} />)
    const card = screen.getByTestId('file-message-card')
    expect(card).toHaveTextContent('2026Q3-项目复盘.pdf')
    expect(card).toHaveTextContent('2.37 MB')
    expect(card).toHaveAttribute('data-owner', 'other')
    fireEvent.click(screen.getByRole('button', { name: 'chat.window.download' }))
    expect(onDownload).toHaveBeenCalledWith(pdf)
  })

  it('没有文件名时退回「未命名文件」，没有大小时不显示', () => {
    const unnamed = makeMessage({ message_uuid: 'f-x', message_type: 'file', message_content: '', filename: null, file_size: null })
    renderHig(<FileMessageCard message={unnamed} isOwn onDownload={() => {}} />)
    const card = screen.getByTestId('file-message-card')
    expect(card).toHaveTextContent('chat.window.unnamedFile')
    expect(card).toHaveAttribute('data-owner', 'self')
    expect(card).not.toHaveTextContent('B')
  })

  it('按扩展名挑图标（pdf 和 zip 不同）', () => {
    const { unmount } = renderHig(<FileMessageCard message={pdf} isOwn={false} onDownload={() => {}} />)
    const pdfIcon = screen.getByTestId('file-icon').innerHTML
    unmount()
    renderHig(<FileMessageCard message={{ ...pdf, message_content: 'a.zip', filename: 'a.zip' }} isOwn={false} onDownload={() => {}} />)
    expect(screen.getByTestId('file-icon').innerHTML).not.toBe(pdfIcon)
  })
})

describe('fileUtils', () => {
  it('从文件 URL 里提取 uuid，识别预签名 URL', () => {
    expect(extractUuidFromUrl('http://x/friends_file/11111111-2222-3333-4444-555555555555?X-Amz-Signature=abc')).toBe('11111111-2222-3333-4444-555555555555')
    expect(extractUuidFromUrl('http://x/file/11111111-2222-3333-4444-555555555555')).toBe('11111111-2222-3333-4444-555555555555')
    expect(extractUuidFromUrl('http://x/other')).toBeNull()
    expect(isPresignedUrl('http://x?X-Amz-Signature=abc')).toBe(true)
    expect(isPresignedUrl('http://x')).toBe(false)
  })

  it('按 MIME 类型归类上传：图片 / 视频 / 其它一律当文档，好友和群的前缀不同', () => {
    const file = (name: string, type: string) => new File(['x'], name, { type })
    expect(classifyUpload(file('a.png', 'image/png'), 'friend')).toEqual({ fileType: 'friend_image', messageType: 'image' })
    expect(classifyUpload(file('a.mov', 'video/quicktime'), 'group')).toEqual({ fileType: 'group_video', messageType: 'video' })
    expect(classifyUpload(file('a.pdf', 'application/pdf'), 'group')).toEqual({ fileType: 'group_document', messageType: 'file' })
  })
})
