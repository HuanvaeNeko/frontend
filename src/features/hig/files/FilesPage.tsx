import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react'
import {
  Check,
  CircleCheck,
  CircleX,
  Download,
  Ellipsis,
  Eye,
  FileImage,
  FileText,
  FileVideoCamera,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  Upload,
} from 'lucide-react'
import { formatFileSize, storageApi, type FileItem, type FileType } from '@/api/storage'
import type { PreviewFile } from '@/components/ui/file-preview'
import { useI18n } from '@/i18n/I18nProvider'
import { dynamic } from '@/lib/dynamic'
import { Button, Glyph, IconButton, Menu, Row, SearchField, Section, SectionHeader, SegmentedControl, Text, Toolbar, ToolbarFlex, type HigIcon, type MenuItem } from '../design'
import { UiEmptyPane, UiPaneLoading, UiSpinner, useUiToast } from '../framework'
import './files.css'

/**
 * 文件页（HIG 版），从旧版 `features/chat/components/FileManager.tsx` + `routes/shell/files.tsx` 移植。
 * 布局沿用联系人页（ContactsPage）那一套：标题工具栏 + 分段控件 + 分组列表。
 * 列表 / 上传 / 预览的请求逻辑和旧版完全一样（storageApi + getPresignedUrl），只是换了皮。
 */

type FilesTab = 'files' | 'upload'
type LoadMode = 'refresh' | 'more'

const PAGE_SIZE = 20
/** 和旧版一致：单文件 500 MB 上限。 */
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024
/** 和旧版一致的可选类型（input[accept]）。 */
const UPLOAD_ACCEPT = 'image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar'
const ROW_ANCHOR = { display: 'flex', width: '100%', minWidth: 0 } as const

// 预览组件依赖 pdf.js：它在模块求值期就引用浏览器专属的 DOMMatrix，Node 里没有，服务端一加载就 500。
// 所以和旧路由 `shell/files.tsx` 一样走仓库的 `dynamic()`（ssr:false），只在客户端水合后按需加载。
// `dynamic` 未水合时会无条件渲染 loading 占位，所以下面只在真的有文件要预览时才挂它。
const FilePreview = dynamic<{ file: PreviewFile | null; onClose: () => void; onDownload?: (file: PreviewFile) => void }>(
  () => import('@/components/ui/file-preview'),
  { loading: () => <div className="hig-files-preview-loading"><UiSpinner size={28} /></div> },
)

const UPLOAD_JOB_ICON: Record<UploadJob['status'], HigIcon> = {
  queued: FileText,
  uploading: LoaderCircle,
  done: CircleCheck,
  error: CircleX,
}

/** 旧版的 getFileType：图片 / 视频 / 其它都算文档；存储位置固定是个人文件。 */
function getFileType(contentType: string): FileType {
  if (contentType.startsWith('image/')) return 'user_image'
  if (contentType.startsWith('video/')) return 'user_video'
  return 'user_document'
}

/** 行首的彩色方块图标：按 MIME 大类换图标和底色。 */
function fileIcon(contentType: string): { icon: HigIcon; color: string } {
  if (contentType.startsWith('image/')) return { icon: FileImage, color: 'var(--sys-indigo)' }
  if (contentType.startsWith('video/')) return { icon: FileVideoCamera, color: 'var(--sys-pink)' }
  return { icon: FileText, color: 'var(--sys-blue)' }
}

/** `YYYY/MM/DD HH:mm`，手动补零（不走 toLocaleString，服务端 / 客户端时区不一致也不会水合错位）。 */
function formatFileTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'string' && err) return err
  return fallback
}

/** 旧版的做法：临时 `<a download>` 点一下。 */
function downloadUrl(url: string, filename: string) {
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

// ---------------------------------------------------------------- 列表数据

interface FileListController {
  files: FileItem[]
  /** 服务端总数（只有刷新时拿到）。 */
  total: number
  loading: boolean
  failure: Error | null
  hasMore: boolean
  load: (mode: LoadMode) => Promise<void>
}

/**
 * 文件列表：第一页刷新 + 加载更多。挂在页面层级，切到「上传」再切回来列表不会重新拉。
 * `loading` 初始为 true：首屏（含 SSR）永远是加载态，不会先闪一下空状态。
 */
function useFileList(): FileListController {
  const [files, setFiles] = useState<FileItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<Error | null>(null)
  const [hasMore, setHasMore] = useState(true)
  const pageRef = useRef(0)
  const busyRef = useRef(false)

  const load = useCallback(async (mode: LoadMode) => {
    if (busyRef.current) return
    busyRef.current = true
    setLoading(true)
    setFailure(null)
    const target = mode === 'refresh' ? 1 : pageRef.current + 1
    try {
      const res = await storageApi.getFileList(target, PAGE_SIZE, 'created_at', 'desc')
      setFiles((prev) => {
        if (mode === 'refresh') return res.files
        // 翻页期间若有新上传，下一页可能和已有行重复，按 uuid 去重
        const seen = new Set(prev.map((file) => file.file_uuid))
        return [...prev, ...res.files.filter((file) => !seen.has(file.file_uuid))]
      })
      setTotal(res.total)
      pageRef.current = target
      setHasMore(res.has_more)
    } catch (err) {
      // 失败原因在渲染时再翻译（空信息时退回 i18n 文案），这样 load 不依赖 t、只创建一次
      setFailure(err instanceof Error ? err : new Error(typeof err === 'string' ? err : ''))
    } finally {
      busyRef.current = false
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load('refresh')
  }, [load])

  return { files, total, loading, failure, hasMore, load }
}

// ---------------------------------------------------------------- 文件行

interface FileRowProps {
  file: FileItem
  previewLabel: string
  downloadLabel: string
  moreLabel: string
  onPreview: (file: FileItem) => void
  onDownload: (file: FileItem) => void
}

const FileRow = memo(function FileRow({ file, previewLabel, downloadLabel, moreLabel, onPreview, onDownload }: FileRowProps) {
  const previewable = file.preview_support === 'inline_preview'
  const { icon, color } = fileIcon(file.content_type)
  const items: MenuItem[] = [
    ...(previewable ? [{ id: 'preview', label: previewLabel, icon: <Glyph icon={Eye} size={17} /> }] : []),
    { id: 'download', label: downloadLabel, icon: <Glyph icon={Download} size={17} /> },
  ]

  // 行里的按钮各自处理点击，并阻止冒泡，避免同时触发整行的预览
  const previewClick = (event: MouseEvent) => {
    event.stopPropagation()
    onPreview(file)
  }
  const downloadClick = (event: MouseEvent) => {
    event.stopPropagation()
    onDownload(file)
  }

  return (
    <Menu
      items={items}
      onSelect={(id) => (id === 'preview' ? onPreview(file) : onDownload(file))}
      align="end"
      anchorStyle={ROW_ANCHOR}
    >
      {({ open, toggle, triggerProps }) => (
        <div
          className="hig-files-row"
          data-testid={`file-row-${file.file_uuid}`}
          data-preview={previewable ? 'true' : 'false'}
          data-menu-open={open ? 'true' : undefined}
          {...(previewable
            ? {
                role: 'button',
                tabIndex: 0,
                onClick: () => onPreview(file),
                onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onPreview(file)
                  }
                },
              }
            : {})}
        >
          <Row
            title={file.filename}
            subtitle={`${formatFileSize(file.file_size)} · ${formatFileTime(file.created_at)}`}
            icon={<Glyph icon={icon} size={17} />}
            iconColor={color}
            chevron={false}
            accessory={
              <>
                {previewable && (
                  <IconButton label={previewLabel} data-testid="file-open" className="hig-files-row-open" onClick={previewClick}>
                    <Glyph icon={Eye} size={17} />
                  </IconButton>
                )}
                <IconButton label={downloadLabel} data-testid="file-download" onClick={downloadClick}>
                  <Glyph icon={Download} size={17} />
                </IconButton>
                <IconButton label={moreLabel} data-testid={`file-menu-${file.file_uuid}`} {...triggerProps} onClick={(event: MouseEvent) => { event.stopPropagation(); toggle() }}>
                  <Glyph icon={Ellipsis} size={17} />
                </IconButton>
              </>
            }
          />
        </div>
      )}
    </Menu>
  )
})

// 加载失败：列表位置上的一张卡（标题 + 原因 + 重试）
function LoadErrorRow({ message, onRetry, retryLabel, title }: { message: string; onRetry: () => void; retryLabel: string; title: string }) {
  return (
    <div className="hig-files-notice" role="alert">
      <Section>
        <Row
          title={title}
          subtitle={message}
          chevron={false}
          accessory={
            <Button size="small" variant="gray" data-testid="files-retry" onClick={onRetry}>
              {retryLabel}
            </Button>
          }
        />
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------- 「我的文件」分页

interface FilesTabProps {
  list: FileListController
  query: string
  onRetry: () => void
  onLoadMore: () => void
  onGoUpload: () => void
  onPreview: (file: FileItem) => void
  onDownload: (file: FileItem) => void
}

function FilesTabBody({ list, query, onRetry, onLoadMore, onGoUpload, onPreview, onDownload }: FilesTabProps) {
  const { t } = useI18n()
  const { files, total, loading, failure, hasMore } = list
  const error = failure ? failure.message || t('chat.fileManager.loadFailedDesc') : null

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? files.filter((file) => file.filename.toLowerCase().includes(q)) : files
  }, [files, query])

  const previewLabel = t('chat.window.preview')
  const downloadLabel = t('chat.window.download')
  const moreLabel = t('chat.fileManager.moreActions')

  if (loading && files.length === 0) return <UiPaneLoading label={t('shell.list.loading')} />
  if (error && files.length === 0) {
    return <LoadErrorRow title={t('chat.fileManager.loadFailedTitle')} message={error} onRetry={onRetry} retryLabel={t('shell.list.retry')} />
  }
  if (files.length === 0) {
    return (
      <div className="hig-files-state" data-testid="files-empty">
        <UiEmptyPane
          title={t('chat.fileManager.noFiles')}
          action={
            <Button variant="gray" onClick={onGoUpload}>
              {t('shell.modals.upload')}
            </Button>
          }
        >
          {t('chat.fileManager.noFilesHint')}
        </UiEmptyPane>
      </div>
    )
  }
  if (filtered.length === 0) {
    return (
      <div className="hig-files-state" data-testid="files-no-match">
        <UiEmptyPane title={t('chat.fileManager.noMatch')} />
      </div>
    )
  }

  return (
    <div className="hig-pane-body hig-files-list">
      {error && (
        <LoadErrorRow title={t('chat.fileManager.loadFailedTitle')} message={error} onRetry={onLoadMore} retryLabel={t('shell.list.retry')} />
      )}
      <SectionHeader>{t('chat.fileManager.totalFiles', { count: query.trim() ? filtered.length : total })}</SectionHeader>
      <Section>
        {filtered.map((file) => (
          <FileRow key={file.file_uuid} file={file} previewLabel={previewLabel} downloadLabel={downloadLabel} moreLabel={moreLabel} onPreview={onPreview} onDownload={onDownload} />
        ))}
      </Section>
      {hasMore && (
        <div className="hig-files-more">
          <Button variant="gray" data-testid="files-load-more" disabled={loading} onClick={onLoadMore}>
            {loading ? <UiSpinner size={16} /> : null}
            {t('chat.fileManager.loadMore')}
          </Button>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- 「上传」分页

type UploadStatus = 'queued' | 'uploading' | 'done' | 'error'

interface UploadJob {
  key: number
  name: string
  percent: number
  status: UploadStatus
  error?: string
}

interface UploadTabProps {
  onUploaded: () => void
}

function UploadTabBody({ onUploaded }: UploadTabProps) {
  const { t } = useI18n()
  const toast = useUiToast()
  const [jobs, setJobs] = useState<UploadJob[]>([])
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const busyRef = useRef(false)
  const nextKeyRef = useRef(1)
  const running = jobs.some((job) => job.status === 'queued' || job.status === 'uploading')

  const patchJob = (key: number, patch: Partial<UploadJob>) => {
    setJobs((prev) => prev.map((job) => (job.key === key ? { ...job, ...patch } : job)))
  }

  /** 逐个上传（和旧版一样一次只跑一个，进度条不会互相打架），全部结束后刷新列表。 */
  const runUploads = async (files: File[]) => {
    if (files.length === 0 || busyRef.current) return
    busyRef.current = true
    const batch = files.map<UploadJob>((file) => ({ key: nextKeyRef.current++, name: file.name, percent: 0, status: 'queued' }))
    setJobs(batch)
    for (let index = 0; index < batch.length; index++) {
      const job = batch[index]
      const file = files[index]
      if (file.size > MAX_UPLOAD_BYTES) {
        const reason = t('chat.fileManager.fileTooLargeDesc', { size: formatFileSize(MAX_UPLOAD_BYTES) })
        patchJob(job.key, { status: 'error', error: reason })
        toast.error(t('chat.fileManager.fileTooLargeTitle'), reason)
        continue
      }
      patchJob(job.key, { status: 'uploading', percent: 0 })
      try {
        await storageApi.uploadFile(file, getFileType(file.type), 'user_files', undefined, (progress) => {
          patchJob(job.key, { percent: Math.round(progress.percent) })
        })
        patchJob(job.key, { status: 'done', percent: 100 })
        toast.success(t('chat.fileManager.uploadSuccess'), t('chat.fileManager.fileUploaded', { name: file.name }))
      } catch (err) {
        const reason = errorMessage(err, t('chat.fileManager.uploadFailedDesc'))
        patchJob(job.key, { status: 'error', error: reason })
        toast.error(t('chat.fileManager.uploadFailedTitle'), reason)
      }
    }
    busyRef.current = false
    onUploaded()
  }

  const openPicker = () => inputRef.current?.click()

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    void runUploads(Array.from(event.dataTransfer.files))
  }

  const jobLabel = (job: UploadJob): string => {
    if (job.status === 'uploading') return t('chat.fileManager.uploadingPercent', { progress: job.percent })
    if (job.status === 'done') return t('chat.fileManager.uploadSuccess')
    if (job.status === 'error') return t('chat.fileManager.uploadFailedTitle')
    return t('chat.fileManager.uploading')
  }

  return (
    <div className="hig-pane-body hig-files-upload">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: 键盘用户走里面的「选择文件」按钮，整块可点只是鼠标便利 */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 同上；这块同时也是拖拽投放区 */}
      <div
        className="hig-files-drop"
        data-testid="files-drop"
        data-dragging={dragging ? 'true' : 'false'}
        onClick={(event) => {
          // 里面的按钮自己会打开选择器，别重复触发
          if ((event.target as Element).closest('button')) return
          openPicker()
        }}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          className="hig-files-input"
          type="file"
          multiple
          accept={UPLOAD_ACCEPT}
          disabled={running}
          tabIndex={-1}
          aria-label={t('chat.fileManager.selectFile')}
          data-testid="files-upload-input"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            void runUploads(files)
          }}
        />
        <span className="hig-files-drop-icon">
          <Glyph icon={Upload} size={24} />
        </span>
        <Text variant="headline">{t('chat.fileManager.uploadFile')}</Text>
        <Text as="p" variant="callout" tone="secondary">
          {t('chat.fileManager.clickOrDrag')}
        </Text>
        <Text as="p" variant="footnote" tone="tertiary">
          {t('chat.fileManager.supportedTypes')}
        </Text>
        <Button variant="prominent" data-testid="files-upload-button" disabled={running} onClick={openPicker}>
          {running ? <UiSpinner size={16} /> : null}
          {running ? t('chat.fileManager.uploading') : t('chat.fileManager.selectFile')}
        </Button>
      </div>

      {jobs.length > 0 && (
        <div className="hig-files-jobs">
          {jobs.map((job) => {
            const JobIcon = UPLOAD_JOB_ICON[job.status]
            return (
              <div key={job.key} className="hig-files-job" data-testid={`files-upload-job-${job.key}`}>
                <div className="hig-files-job-head">
                  <span className="hig-files-job-icon" data-status={job.status}>
                    <Glyph icon={JobIcon} size={17} className={job.status === 'uploading' ? 'hig-files-spin' : undefined} />
                  </span>
                  <Text variant="subheadline" className="hig-truncate hig-files-job-name">
                    {job.name}
                  </Text>
                  <Text variant="footnote" tone={job.status === 'error' ? 'default' : 'secondary'} className={job.status === 'error' ? 'hig-files-job-error' : undefined}>
                    {jobLabel(job)}
                  </Text>
                </div>
                {job.status === 'uploading' && (
                  <div
                    className="hig-files-job-track"
                    role="progressbar"
                    aria-label={t('chat.fileManager.uploading')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={job.percent}
                    data-testid="files-upload-progress"
                  >
                    <span className="hig-files-job-fill" style={{ width: `${job.percent}%` }} />
                  </div>
                )}
                {job.status === 'error' && job.error && (
                  <Text as="p" variant="footnote" className="hig-files-job-error">
                    {job.error}
                  </Text>
                )}
              </div>
            )
          })}
        </div>
      )}

      <SectionHeader>{t('chat.fileManager.storageLocation')}</SectionHeader>
      <Section>
        <Row
          icon={<Glyph icon={FolderOpen} size={17} />}
          iconColor="var(--sys-blue)"
          title={t('chat.fileManager.storagePersonal')}
          subtitle={t('chat.fileManager.storagePersonalDesc')}
          chevron={false}
          accessory={<Glyph icon={Check} size={17} />}
        />
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------- 页面

export default function FilesPage() {
  const { t } = useI18n()
  const toast = useUiToast()
  const [tab, setTab] = useState<FilesTab>('files')
  const [query, setQuery] = useState('')
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null)
  const list = useFileList()

  const openPreview = useCallback(
    async (file: FileItem) => {
      try {
        const url = await storageApi.getPresignedUrl(file.file_uuid, 'preview')
        setPreviewFile({ url, name: file.filename, type: file.content_type, size: file.file_size })
      } catch (err) {
        toast.error(t('chat.fileManager.previewFailedTitle'), errorMessage(err, t('chat.fileManager.previewFailedDesc')))
      }
    },
    [t, toast],
  )

  const download = useCallback(
    async (file: FileItem) => {
      try {
        const url = await storageApi.getPresignedUrl(file.file_uuid, 'download')
        downloadUrl(url, file.filename)
      } catch (err) {
        toast.error(t('chat.fileManager.downloadFailedTitle'), errorMessage(err, t('chat.fileManager.downloadFailedDesc')))
      }
    },
    [t, toast],
  )

  const { load } = list
  const refresh = useCallback(() => {
    void load('refresh')
  }, [load])
  const loadMore = useCallback(() => {
    void load('more')
  }, [load])
  const goUpload = useCallback(() => setTab('upload'), [])

  return (
    <div className="hig-files" data-testid="files-page">
      <div className="hig-files-inner">
        <header className="hig-files-header">
          <Toolbar className="hig-files-titlebar">
            <Text as="h1" variant="title1">
              {t('shell.nav.files')}
            </Text>
            <ToolbarFlex />
            {tab === 'files' && (
              <>
                <SearchField
                  className="hig-files-search"
                  data-testid="files-search"
                  value={query}
                  onChange={setQuery}
                  placeholder={t('chat.fileManager.searchPlaceholder')}
                  aria-label={t('chat.fileManager.searchPlaceholder')}
                />
                <IconButton label={t('chat.fileManager.refresh')} data-testid="files-refresh" onClick={refresh}>
                  <Glyph icon={RefreshCw} size={20} className={list.loading ? 'hig-files-spin' : undefined} />
                </IconButton>
              </>
            )}
          </Toolbar>
          <SegmentedControl<FilesTab>
            className="hig-files-segments"
            label={t('chat.fileManager.segmentsLabel')}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'files', label: t('shell.modals.files') },
              { value: 'upload', label: t('shell.modals.upload') },
            ]}
          />
        </header>
        <section className="hig-files-tab" data-testid={`files-tab-${tab}`}>
          {tab === 'files' ? (
            <FilesTabBody
              list={list}
              query={query}
              onRetry={refresh}
              onLoadMore={loadMore}
              onGoUpload={goUpload}
              onPreview={openPreview}
              onDownload={download}
            />
          ) : (
            <UploadTabBody onUploaded={refresh} />
          )}
        </section>
      </div>
      {previewFile ? <FilePreview file={previewFile} onClose={() => setPreviewFile(null)} onDownload={(file) => downloadUrl(file.url, file.name)} /> : null}
    </div>
  )
}
