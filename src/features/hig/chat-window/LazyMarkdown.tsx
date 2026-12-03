import { memo, useEffect, useState, type ReactNode } from 'react'
import type { DeviceNavigator } from '@/lib/deviceCapability'
import { useHydrated } from '@/lib/useHydrated'
import { looksLikeMarkdown } from './looksLikeMarkdown'

type MarkdownComponent = typeof import('@/components/ui/markdown').Markdown
type Status = 'pending' | 'ready' | 'failed'

let loaded: MarkdownComponent | null = null
let inflight: Promise<MarkdownComponent> | null = null
let warnedFailure = false

/**
 * 按需加载 Markdown 渲染器（`components/ui/markdown` 连同 KaTeX / highlight.js，约 180 KB gzip）。
 * 同一时刻并发调用共享一个 Promise；加载失败时把进行中的 Promise 清掉，下一次调用（新消息 / 重新进入会话）会重试，
 * 但只 `console.warn` 一次。失败不会抛到渲染层——调用方自己 catch，消息保持纯文本。
 */
export function loadMarkdown(): Promise<MarkdownComponent> {
  if (loaded) return Promise.resolve(loaded)
  if (!inflight) {
    // 注意不要把 .then/.catch 直接链在 import() 上：Vite 会把整条链包进 __vitePreload 的回调里，
    // 样式预加载失败（CSS 404 / 网络断）时整条链根本不会执行，失败处理就落空了。
    // 先把 import() 的结果放进变量再链，处理函数挂在外层 Promise 上，两种失败都能接住。
    const chunk = import('@/components/ui/markdown')
    inflight = chunk
      .then((mod) => {
        loaded = mod.Markdown
        return loaded
      })
      .catch((error: unknown) => {
        inflight = null
        if (!warnedFailure) {
          warnedFailure = true
          console.warn('[hig] Markdown 渲染器加载失败，消息按纯文本显示', error)
        }
        throw error
      })
  }
  return inflight
}

/** 浏览器空闲时执行；不支持 requestIdleCallback 的环境退化为 setTimeout。返回取消函数。 */
function whenIdle(task: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(task, { timeout: 2000 })
    return () => window.cancelIdleCallback(id)
  }
  const timer = window.setTimeout(task, 200)
  return () => window.clearTimeout(timer)
}

/**
 * 聊天页挂载后，等浏览器空闲（最长 2s）在后台把 Markdown chunk 拉下来一次，
 * 用户真正打开含 Markdown 的会话时基本无感。省流量模式（navigator.connection.saveData）不预热。
 * 服务端和水合期间不做事：这个 chunk 不能出现在首屏 HTML 里。
 */
export function useMarkdownPrewarm(): void {
  const hydrated = useHydrated()
  useEffect(() => {
    if (!hydrated || loaded || inflight) return
    if ((navigator as DeviceNavigator).connection?.saveData === true) return
    return whenIdle(() => {
      loadMarkdown().catch(() => undefined)
    })
  }, [hydrated])
}

/** 和 `components/ui/markdown` 外层 div 一致的类名：那个模块在懒加载 chunk 里，这里只能复制一份 */
const WRAPPER_CLASS = 'markdown-body prose prose-slate dark:prose-invert max-w-none hig-markdown'

/** 纯文本形态：结构和 react-markdown 对无语法文本的输出一致（div > p），水合前后 / 切换前后高度不变 */
function PlainText({ text }: { text: string }) {
  return (
    <div className={`${WRAPPER_CLASS} whitespace-pre-wrap`}>
      {text ? <p className="my-2 leading-relaxed">{text}</p> : null}
    </div>
  )
}

/**
 * 有 Markdown 的内容：服务端和水合完成前按 `pending` 画（文本消息是纯文本，卡片是占位条），
 * 水合后发起加载，渲染器就绪后原位替换成富文本——同一次提交里换掉，没有 Suspense 的「清空再填」。
 * 加载失败就一直停在 pending 形态，不会白屏。
 */
function LazyMarkdown({ text, pending }: { text: string; pending: ReactNode }) {
  const hydrated = useHydrated()
  const [status, setStatus] = useState<Status>(() => (loaded ? 'ready' : 'pending'))
  useEffect(() => {
    if (!hydrated || status !== 'pending') return
    let alive = true
    loadMarkdown().then(
      () => {
        if (alive) setStatus('ready')
      },
      () => {
        if (alive) setStatus('failed')
      },
    )
    return () => {
      alive = false
    }
  }, [hydrated, status])
  const Renderer = hydrated && status === 'ready' ? loaded : null
  return Renderer ? <Renderer className="hig-markdown">{text}</Renderer> : <>{pending}</>
}

/**
 * 文本消息：没有任何 Markdown 语法的消息直接按纯文本画，根本不去碰渲染器 chunk；
 * 有语法的先纯文本、渲染器就绪后替换。memo 住，消息列表重渲染时不重复跑启发式。
 */
export const MessageMarkdown = memo(function MessageMarkdown({ text }: { text: string }) {
  if (!looksLikeMarkdown(text)) return <PlainText text={text} />
  return <LazyMarkdown text={text} pending={<PlainText text={text} />} />
})

/** 卡片里的 markdown 节点：内容一定是富文本，渲染器就绪前显示几条灰条占位（卡片标题等纯文本节点照常显示） */
export const CardMarkdown = memo(function CardMarkdown({ text }: { text: string }) {
  return <LazyMarkdown text={text} pending={<CardMarkdownPending />} />
})

function CardMarkdownPending() {
  return (
    <div className="hig-markdown hig-markdown-pending" aria-busy="true" data-testid="card-markdown-pending">
      <span />
      <span />
      <span />
    </div>
  )
}
