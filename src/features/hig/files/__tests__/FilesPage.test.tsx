import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileItem, FileListResponse } from '@/api/storage'
import FilePreview from '@/components/ui/file-preview'
import FilesPage from '../FilesPage'

type StorageApi = typeof import('@/api/storage').storageApi
type OnProgress = NonNullable<Parameters<StorageApi['uploadFile']>[4]>

const hoisted = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), show: vi.fn() },
  getFileList: vi.fn<StorageApi['getFileList']>(),
  uploadFile: vi.fn<StorageApi['uploadFile']>(),
  getPresignedUrl: vi.fn<StorageApi['getPresignedUrl']>(),
}))

// 只替换 useUiToast：其它框架组件保持原样
vi.mock('@/features/hig/framework', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hig/framework')>()),
  useUiToast: () => hoisted.toast,
}))

// storageApi 三个方法换成假实现；formatFileSize 等保持原样
vi.mock('@/api/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/storage')>()
  return {
    ...actual,
    storageApi: {
      ...actual.storageApi,
      getFileList: hoisted.getFileList,
      uploadFile: hoisted.uploadFile,
      getPresignedUrl: hoisted.getPresignedUrl,
    },
  }
})

vi.mock('@/lib/uploadsInFlight', () => ({
  trackUpload: (run: () => Promise<unknown>) => run(),
  hasUploadsInFlight: () => false,
}))

// 预览组件按需加载（pdf.js 在 Node 里求值会炸），这里只关心它被用什么参数挂上
vi.mock('@/components/ui/file-preview', () => ({ default: vi.fn(() => null) }))
const previewMock = vi.mocked(FilePreview)

const ACCEPT = 'image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar'
const MAX_BYTES = 500 * 1024 * 1024

function file(over: Partial<FileItem> = {}): FileItem {
  return {
    file_uuid: 'f1',
    filename: 'a.pdf',
    file_size: 1024,
    content_type: 'application/pdf',
    preview_support: 'inline_preview',
    created_at: '2026-01-02T03:04:00',
    file_url: '',
    file_hash: '',
    ...over,
  }
}

function page(files: FileItem[], hasMore = false): FileListResponse {
  return { files, total: files.length, page: 1, page_size: 20, total_pages: 1, has_more: hasMore }
}

function selected(...files: File[]): { target: { files: File[] } } {
  return { target: { files } }
}

function switchToUpload() {
  render(<FilesPage />)
  fireEvent.click(screen.getByRole('radio', { name: '上传' }))
  return screen.getByTestId('files-upload-input')
}

beforeEach(() => {
  for (const mock of Object.values(hoisted.toast)) mock.mockReset()
  previewMock.mockClear()
  hoisted.getFileList.mockReset().mockResolvedValue(page([]))
  hoisted.uploadFile.mockReset().mockResolvedValue({ fileUrl: 'https://files.test/uploaded', isInstant: false })
  hoisted.getPresignedUrl.mockReset().mockImplementation(async (uuid, operation = 'download') => `https://files.test/${uuid}?${operation}`)
})

describe('FilesPage / 上传', () => {
  it('上传入口：multiple + 和旧版一致的 accept 列表', () => {
    const input = switchToUpload()
    expect(input).toHaveAttribute('type', 'file')
    expect(input).toHaveAttribute('multiple')
    expect(input).toHaveAttribute('accept', ACCEPT)
    expect(screen.getByRole('button', { name: '选择文件' })).toBeInTheDocument()
    // 列表分页里的搜索框不在上传分页
    expect(screen.queryByTestId('files-search')).not.toBeInTheDocument()
  })

  it('超过 500MB 的文件不发起上传，提示上限', async () => {
    const input = switchToUpload()
    const big = new File(['x'], '巨.mkv', { type: 'video/mp4' })
    Object.defineProperty(big, 'size', { value: MAX_BYTES + 1 })

    fireEvent.change(input, selected(big))

    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalled())
    expect(hoisted.uploadFile).not.toHaveBeenCalled()
    expect(hoisted.toast.error).toHaveBeenCalledWith('文件过大', '文件大小不能超过 500.00 MB')
    expect(screen.getByText('文件大小不能超过 500.00 MB')).toBeInTheDocument()
  })

  it('按 MIME 分类上传到个人文件，逐个显示进度，完成后刷新列表', async () => {
    const input = switchToUpload()
    const listCallsBefore = hoisted.getFileList.mock.calls.length
    let report: OnProgress | undefined
    let finish: () => void = () => {}
    hoisted.uploadFile.mockImplementation(
      (_file, _fileType, _location, _relatedId, onProgress) =>
        new Promise((resolve) => {
          report = onProgress
          finish = () => resolve({ fileUrl: 'https://files.test/uploaded', isInstant: false })
        }),
    )

    const jpg = new File(['x'], '照片.jpg', { type: 'image/jpeg' })
    const mkv = new File(['x'], '片段.mkv', { type: 'video/x-matroska' })
    fireEvent.change(input, selected(jpg, mkv))

    await waitFor(() => expect(hoisted.uploadFile).toHaveBeenCalledTimes(1))
    expect(hoisted.uploadFile.mock.calls[0].slice(0, 4)).toEqual([jpg, 'user_image', 'user_files', undefined])
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')

    act(() => report?.({ percent: 42, loaded: 0, total: 0, currentChunk: 1, totalChunks: 1 }))
    expect(screen.getByTestId('files-upload-progress')).toHaveAttribute('aria-valuenow', '42')
    expect(screen.getByText('上传中 42%')).toBeInTheDocument()

    await act(async () => finish())
    expect(hoisted.toast.success).toHaveBeenCalledWith('上传成功', '照片.jpg 已上传')

    // 第二个文件接着跑，视频归到 user_video
    await waitFor(() => expect(hoisted.uploadFile).toHaveBeenCalledTimes(2))
    expect(hoisted.uploadFile.mock.calls[1].slice(0, 4)).toEqual([mkv, 'user_video', 'user_files', undefined])
    await act(async () => finish())

    await waitFor(() => expect(screen.getAllByText('上传成功')).toHaveLength(2))
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    // 一批传完后刷新列表
    expect(hoisted.getFileList.mock.calls.length).toBe(listCallsBefore + 1)
  })

  it('上传失败：toast 带后端信息，行内标红', async () => {
    const input = switchToUpload()
    hoisted.uploadFile.mockRejectedValueOnce(new Error('分片校验失败'))

    fireEvent.change(input, selected(new File(['x'], 'a.pdf', { type: 'application/pdf' })))

    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('上传失败', '分片校验失败'))
    expect(screen.getByText('分片校验失败')).toBeInTheDocument()
  })

  it('拖拽投放区也能触发上传', () => {
    switchToUpload()
    const drop = screen.getByTestId('files-drop')
    const png = new File(['x'], 'b.png', { type: 'image/png' })
    fireEvent.drop(drop, { dataTransfer: { files: [png] } })
    expect(hoisted.uploadFile).toHaveBeenCalledWith(png, 'user_image', 'user_files', undefined, expect.any(Function))
  })
})

describe('FilesPage / 列表状态', () => {
  it('首次加载显示加载态', () => {
    hoisted.getFileList.mockReturnValueOnce(new Promise(() => {}))
    render(<FilesPage />)
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByText('加载中...')).toBeInTheDocument()
    expect(screen.queryByTestId('files-empty')).not.toBeInTheDocument()
  })

  it('加载失败：错误行 + 重试重新拉取', async () => {
    hoisted.getFileList.mockRejectedValueOnce(new Error('网关超时'))
    render(<FilesPage />)

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('加载失败')).toBeInTheDocument()
    expect(within(alert).getByText('网关超时')).toBeInTheDocument()
    expect(within(alert).getByText('重试')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('files-retry'))
    await waitFor(() => expect(hoisted.getFileList).toHaveBeenCalledTimes(2))
    await screen.findByTestId('files-empty')
  })

  it('空列表：空状态 + 去上传按钮', async () => {
    render(<FilesPage />)
    const empty = await screen.findByTestId('files-empty')
    expect(within(empty).getByText('暂无文件')).toBeInTheDocument()
    expect(within(empty).getByText('上传文件后将在这里显示')).toBeInTheDocument()
    expect(screen.queryByTestId('files-no-match')).not.toBeInTheDocument()

    fireEvent.click(within(empty).getByRole('button', { name: '上传' }))
    expect(screen.getByTestId('files-upload-input')).toBeInTheDocument()
  })

  it('有文件但搜索不到：显示「没有匹配的文件」而不是空状态', async () => {
    hoisted.getFileList.mockResolvedValue(page([file({ filename: '手册.pdf' })]))
    render(<FilesPage />)
    await screen.findByTestId('file-row-f1')

    fireEvent.change(screen.getByTestId('files-search'), { target: { value: 'zzz' } })

    const noMatch = screen.getByTestId('files-no-match')
    expect(within(noMatch).getByText('没有匹配的文件')).toBeInTheDocument()
    expect(screen.queryByTestId('files-empty')).not.toBeInTheDocument()
    expect(screen.queryByTestId('file-row-f1')).not.toBeInTheDocument()

    fireEvent.change(screen.getByTestId('files-search'), { target: { value: '手册' } })
    expect(screen.getByTestId('file-row-f1')).toBeInTheDocument()
  })

  it('加载更多：翻到下一页，没有更多时按钮消失', async () => {
    hoisted.getFileList.mockImplementation(async (pageNumber = 1) =>
      pageNumber === 1 ? page([file({ file_uuid: 'p1', filename: '一.txt', content_type: 'text/plain', preview_support: 'none' })], true) : page([file({ file_uuid: 'p2', filename: '二.txt', content_type: 'text/plain', preview_support: 'none' })]),
    )
    render(<FilesPage />)
    await screen.findByTestId('file-row-p1')

    fireEvent.click(screen.getByTestId('files-load-more'))
    await screen.findByTestId('file-row-p2')

    expect(hoisted.getFileList.mock.calls.map((call) => call[0])).toEqual([1, 2])
    expect(hoisted.getFileList.mock.calls[0]).toEqual([1, 20, 'created_at', 'desc'])
    expect(screen.getByTestId('file-row-p1')).toBeInTheDocument()
    expect(screen.queryByTestId('files-load-more')).not.toBeInTheDocument()
  })
})

describe('FilesPage / 行操作', () => {
  const PDF = file({ file_uuid: 'pdf', filename: '手册.pdf', preview_support: 'inline_preview', file_size: 2048 })
  const ZIP = file({ file_uuid: 'zip', filename: '包.zip', content_type: 'application/zip', preview_support: 'none' })

  beforeEach(() => {
    hoisted.getFileList.mockResolvedValue(page([PDF, ZIP]))
  })

  it('行：文件名 + 大小·时间，只有 inline_preview 的行可预览', async () => {
    render(<FilesPage />)
    const pdfRow = await screen.findByTestId('file-row-pdf')
    expect(within(pdfRow).getByText('手册.pdf')).toBeInTheDocument()
    expect(within(pdfRow).getByText('2.00 KB · 2026/01/02 03:04')).toBeInTheDocument()
    expect(pdfRow).toHaveAttribute('role', 'button')
    expect(within(pdfRow).getByTestId('file-open')).toHaveAccessibleName('预览')

    const zipRow = screen.getByTestId('file-row-zip')
    expect(zipRow).not.toHaveAttribute('role')
    expect(within(zipRow).queryByTestId('file-open')).not.toBeInTheDocument()
    expect(within(zipRow).getByTestId('file-download')).toHaveAccessibleName('下载')
    expect(screen.getAllByTestId('file-open')).toHaveLength(1)
  })

  it('点行 / 点预览按钮：取 preview 链接并挂上预览组件', async () => {
    render(<FilesPage />)
    await screen.findByTestId('file-row-pdf')

    fireEvent.click(screen.getByTestId('file-row-pdf'))
    await waitFor(() => expect(hoisted.getPresignedUrl).toHaveBeenCalledTimes(1))
    expect(hoisted.getPresignedUrl).toHaveBeenCalledWith('pdf', 'preview')
    await waitFor(() => expect(previewMock).toHaveBeenCalled())
    // React 19 调函数组件时会多传一个 undefined 的第二参数，所以只看第一个
    expect(previewMock.mock.lastCall?.[0]).toMatchObject({
      file: { url: 'https://files.test/pdf?preview', name: '手册.pdf', type: 'application/pdf', size: 2048 },
    })

    // 行里的按钮自己处理点击，不会再冒泡触发一次整行预览
    fireEvent.click(screen.getByTestId('file-open'))
    await waitFor(() => expect(hoisted.getPresignedUrl).toHaveBeenCalledTimes(2))

    // 不可预览的行点了没反应
    fireEvent.click(screen.getByTestId('file-row-zip'))
    expect(hoisted.getPresignedUrl).toHaveBeenCalledTimes(2)
  })

  it('下载按钮：取 download 链接后用 <a download> 触发', async () => {
    const clicks: { href: string; download: string }[] = []
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.href, download: this.download })
    })
    render(<FilesPage />)
    await screen.findByTestId('file-row-zip')

    fireEvent.click(within(screen.getByTestId('file-row-zip')).getByTestId('file-download'))

    await waitFor(() => expect(clicks).toEqual([{ href: 'https://files.test/zip?download', download: '包.zip' }]))
    expect(hoisted.getPresignedUrl).toHaveBeenCalledWith('zip', 'download')
    expect(hoisted.getPresignedUrl).not.toHaveBeenCalledWith('zip', 'preview')
    clickSpy.mockRestore()
  })

  it('行尾菜单：预览只对 inline_preview 的文件出现，下载走 download 链接', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<FilesPage />)
    await screen.findByTestId('file-row-zip')

    fireEvent.click(screen.getByTestId('file-menu-zip'))
    expect(await screen.findByRole('menuitem', { name: '下载' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: '预览' })).not.toBeInTheDocument()
    // 打开菜单不算点行
    expect(hoisted.getPresignedUrl).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('menuitem', { name: '下载' }))
    await waitFor(() => expect(hoisted.getPresignedUrl).toHaveBeenCalledWith('zip', 'download'))

    fireEvent.click(screen.getByTestId('file-menu-pdf'))
    expect(await screen.findByRole('menuitem', { name: '预览' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: '预览' }))
    await waitFor(() => expect(hoisted.getPresignedUrl).toHaveBeenCalledWith('pdf', 'preview'))
    clickSpy.mockRestore()
  })

  it('预览 / 下载链接拿不到时 toast 报错', async () => {
    hoisted.getPresignedUrl.mockRejectedValueOnce(new Error('签名过期'))
    render(<FilesPage />)
    await screen.findByTestId('file-row-pdf')

    fireEvent.click(screen.getByTestId('file-open'))
    await waitFor(() => expect(hoisted.toast.error).toHaveBeenCalledWith('预览失败', '签名过期'))
  })
})

