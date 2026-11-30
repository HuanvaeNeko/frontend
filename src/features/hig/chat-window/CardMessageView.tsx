// biome-ignore-all lint/suspicious/noArrayIndexKey: 卡片节点没有 id；卡片改版时整份内容随 rev 替换，不存在同一列表里的增删重排
import { Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Markdown } from '@/components/ui/markdown'
import { messagesApi } from '@/features/chat/api/messages'
import { CARD_MAX_DEPTH, type CardNode, cardChildren, cardNum, cardStr, isKnownCardNode, parseCard } from '@/features/chat/lib/card'
import { useI18n } from '@/i18n/I18nProvider'
import { toAbsoluteApiUrl } from '@/lib/apiConfig'
import { Button, Glyph, Text } from '../design'
import { UiSpinner } from '../framework/panes'

/**
 * 可交互卡片消息的 Apple HIG 版。节点语义、交互请求体、按钮状态机全部照搬
 * Fluent 版 CardMessageView（再往上是 `chat/components/message/card/CardMessage.tsx`）。
 * 有意简化的一处不变：图表节点内联纯 SVG 画法，颜色换成 HIG 系统色；`markdown` 节点复用旧版 Markdown 渲染器。
 */
type FormValues = Record<string, string>
type Press = (node: CardNode) => Promise<void>

const newNonce = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`

/** 只接受 http(s) 与站内相对路径；javascript:、data: 之类一律不渲染 */
function safeImageUrl(url: string): string | null {
  if (!url) return null
  if (/^https?:\/\//i.test(url)) return url
  if (url.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(url)) return null
  return toAbsoluteApiUrl(url) ?? null
}

const SEMI_BOLD = { fontWeight: 600 }

export function CardMessageView({ messageUuid, content }: { messageUuid: string; content: string }) {
  const { t } = useI18n()
  const doc = useMemo(() => parseCard(content), [content])
  const [form, setForm] = useState<FormValues>({})
  const [failed, setFailed] = useState(false)

  if (!doc) {
    return (
      <Text variant="callout" tone="secondary">
        {t('chat.card.invalid')}
      </Text>
    )
  }

  const press: Press = async (node) => {
    setFailed(false)
    const hasValue = node.value !== undefined
    const hasForm = Object.keys(form).length > 0
    const value = hasValue || hasForm ? { ...(hasValue ? { value: node.value } : {}), ...(hasForm ? { form } : {}) } : null
    try {
      await messagesApi.interact({ message_uuid: messageUuid, action_id: cardStr(node.action_id), value, nonce: newNonce() })
    } catch (error) {
      setFailed(true)
      throw error
    }
  }
  const setField = (id: string, value: string) => setForm((prev) => ({ ...prev, [id]: value }))

  const headerIndex = doc.nodes.findIndex((n) => isKnownCardNode(n) && n.type === 'heading')
  const header = headerIndex >= 0 ? doc.nodes[headerIndex] : null

  return (
    <div className="flex flex-col gap-2" style={{ width: 'min(360px, 70vw)' }} data-testid="card-message">
      {header ? (
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px]" style={{ background: 'color-mix(in srgb, var(--tint) 14%, transparent)', color: 'var(--tint)' }}>
            <Glyph icon={Sparkles} size={17} />
          </span>
          <span className="min-w-0 truncate">
            <Text as="h3" variant="headline" style={{ fontSize: 14 }}>
              {cardStr(header.text)}
            </Text>
          </span>
        </div>
      ) : null}
      {doc.nodes.map((node, i) => (i === headerIndex ? null : <CardNodeView key={i} node={node} depth={1} form={form} setField={setField} press={press} />))}
      {failed ? (
        <p role="alert" className="rounded-[8px] px-2 py-1" style={{ background: 'color-mix(in srgb, var(--sys-red) 14%, transparent)', color: 'var(--sys-red)', margin: 0 }}>
          <Text variant="caption">{t('chat.card.actionFailed')}</Text>
        </p>
      ) : null}
    </div>
  )
}

function CardNodeView({ node, depth, form, setField, press }: { node: unknown; depth: number; form: FormValues; setField: (id: string, value: string) => void; press: Press }) {
  const { t } = useI18n()
  if (depth > CARD_MAX_DEPTH || !isKnownCardNode(node)) {
    return (
      <Text variant="caption" tone="secondary">
        {t('chat.card.unsupported')}
      </Text>
    )
  }

  const kids = (className: string) => (
    <div className={className}>
      {cardChildren(node).map((child, i) => (
        <CardNodeView key={i} node={child} depth={depth + 1} form={form} setField={setField} press={press} />
      ))}
    </div>
  )

  switch (node.type) {
    case 'container':
    case 'column':
      return kids('flex min-w-0 flex-col gap-2')
    case 'row':
      return kids('flex min-w-0 flex-wrap gap-2 [&>*]:min-w-0 [&>*]:flex-1')
    case 'divider':
      return <hr style={{ border: 0, borderTop: '1px solid var(--separator)', margin: '2px 0' }} />
    case 'text':
      return (
        <Text variant="callout" className="whitespace-pre-wrap break-words">
          {cardStr(node.text)}
        </Text>
      )
    case 'markdown':
      return <Markdown className="hig-markdown">{cardStr(node.text)}</Markdown>
    case 'heading': {
      const level = node.level === 1 ? 15 : 14
      return (
        <Text as="h4" variant="callout" style={{ ...SEMI_BOLD, fontSize: level, margin: 0 }}>
          {cardStr(node.text)}
        </Text>
      )
    }
    case 'image': {
      const src = safeImageUrl(cardStr(node.url))
      return src ? <img src={src} alt={cardStr(node.alt)} loading="lazy" className="max-h-64 w-auto max-w-full rounded-[8px]" draggable={false} /> : null
    }
    case 'progress': {
      const max = cardNum(node.max) ?? 100
      const value = Math.min(max, Math.max(0, cardNum(node.value) ?? 0))
      const label = cardStr(node.label)
      const percent = Math.round((value / (max || 1)) * 100)
      return (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <Text variant="caption" tone="secondary">
              {label}
            </Text>
            <Text variant="caption" tone="secondary">
              {percent}%
            </Text>
          </div>
          <div role="progressbar" aria-label={label || undefined} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max || 1} className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--fill-secondary)' }}>
            <div className="h-full rounded-full" style={{ width: `${percent}%`, background: 'var(--tint)' }} />
          </div>
        </div>
      )
    }
    case 'stat':
      return (
        <div className="rounded-[10px] px-2.5 py-1.5" style={{ background: 'var(--fill-secondary)' }}>
          <Text as="p" variant="caption" tone="secondary" style={{ margin: 0 }}>
            {cardStr(node.label)}
          </Text>
          <Text as="p" variant="callout" style={{ ...SEMI_BOLD, fontSize: 15, margin: 0 }}>
            {cardStr(node.value)}
          </Text>
        </div>
      )
    case 'table': {
      const columns = Array.isArray(node.columns) ? node.columns.map(cardStr) : []
      const rows = Array.isArray(node.rows) ? (node.rows.filter(Array.isArray) as unknown[][]) : []
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            {columns.length > 0 && (
              <thead>
                <tr>
                  {columns.map((c, i) => (
                    <th key={i} className="px-2 py-1 text-left" style={{ borderBottom: '1px solid var(--separator)' }}>
                      <Text variant="caption" style={SEMI_BOLD}>
                        {c}
                      </Text>
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="px-2 py-1" style={{ borderBottom: '1px solid var(--separator)' }}>
                      <Text variant="caption">{cardStr(cell)}</Text>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case 'chart':
      return <CardChart node={node} />
    case 'log-tail': {
      const lines = (Array.isArray(node.lines) ? node.lines.map(cardStr) : []).slice(-200)
      return (
        <div className="flex flex-col gap-1">
          {cardStr(node.title) ? (
            <Text variant="caption" style={SEMI_BOLD}>
              {cardStr(node.title)}
            </Text>
          ) : null}
          <pre className="max-h-48 overflow-auto p-2" style={{ borderRadius: 8, background: 'var(--fill-secondary)', fontSize: 11, lineHeight: '16px', fontFamily: 'var(--font-mono)', margin: 0 }}>
            {lines.join('\n')}
          </pre>
          {node.truncated === true ? (
            <Text variant="caption" tone="secondary">
              {t('chat.card.truncated')}
            </Text>
          ) : null}
        </div>
      )
    }
    case 'button':
      return (
        <div>
          <ActionButton node={node} press={press} />
        </div>
      )
    case 'action-buttons':
      return (
        <div className="flex flex-wrap gap-2">
          {(Array.isArray(node.buttons) ? node.buttons : [])
            .filter((b): b is CardNode => typeof b === 'object' && b !== null)
            .map((b, i) => (
              <ActionButton key={i} node={b} press={press} />
            ))}
        </div>
      )
    case 'select': {
      const id = cardStr(node.action_id)
      const options = (Array.isArray(node.options) ? node.options : []).filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null)
      return (
        <select aria-label={cardStr(node.label) || cardStr(node.placeholder) || id} value={form[id] ?? ''} onChange={(event) => setField(id, event.target.value)} className="hig-field" style={{ height: 'var(--control-height)', width: '100%' }}>
          <option value="">{cardStr(node.placeholder) || t('chat.card.selectPlaceholder')}</option>
          {options.map((o, i) => (
            <option key={i} value={cardStr(o.value)}>
              {cardStr(o.label) || cardStr(o.value)}
            </option>
          ))}
        </select>
      )
    }
    case 'input': {
      const id = cardStr(node.action_id)
      const label = cardStr(node.label) || undefined
      return (
        <label className="flex flex-col gap-1">
          {label ? (
            <Text variant="caption" tone="secondary">
              {label}
            </Text>
          ) : null}
          <input className="hig-field" style={{ height: 'var(--control-height)' }} aria-label={label} value={form[id] ?? ''} placeholder={cardStr(node.placeholder)} onChange={(event) => setField(id, event.target.value)} />
        </label>
      )
    }
    case 'sandbox':
      return (
        <Text variant="caption" tone="secondary">
          {t('chat.card.richCard')}
        </Text>
      )
  }
}

type ButtonState = 'idle' | 'confirming' | 'running' | 'done' | 'failed'

/** APP ActionButton：confirm 的按钮先变「确认…？」3 秒；执行中 / 已执行 / 失败 2.5 秒后复原 */
function ActionButton({ node, press }: { node: CardNode; press: Press }) {
  const { t } = useI18n()
  const [state, setState] = useState<ButtonState>('idle')
  const label = cardStr(node.text) || cardStr(node.action_id)

  useEffect(() => {
    if (state !== 'confirming' && state !== 'done' && state !== 'failed') return
    const timer = setTimeout(() => setState('idle'), state === 'confirming' ? 3000 : 2500)
    return () => clearTimeout(timer)
  }, [state])

  const click = async () => {
    if (state === 'running') return
    if (node.confirm === true && state !== 'confirming') {
      setState('confirming')
      return
    }
    setState('running')
    try {
      await press(node)
      setState('done')
    } catch {
      setState('failed')
    }
  }

  const text =
    state === 'confirming'
      ? t('chat.card.confirm', { label })
      : state === 'running'
        ? t('chat.card.running')
        : state === 'done'
          ? t('chat.card.done')
          : state === 'failed'
            ? t('chat.card.failed')
            : label

  return (
    <Button type="button" size="small" variant={node.style === 'primary' ? 'prominent' : 'gray'} disabled={state === 'running'} onClick={() => void click()}>
      {state === 'running' ? <UiSpinner size={12} /> : null}
      {text}
    </Button>
  )
}

// ---- 图表：搬自旧 CardChart.tsx（纯 SVG，无图表库），颜色换成 HIG 系统色 ----

interface Point {
  open: number
  high: number
  low: number
  close: number
}

const WIDTH = 320
const PAD = 8

/** chart 节点：`{ title, chart_type: 'candlestick' | 'area', data: [{timestamp, open, high, low, close}], height }` */
function CardChart({ node }: { node: CardNode }) {
  const { t } = useI18n()
  const title = cardStr(node.title)
  const height = Math.min(480, Math.max(120, cardNum(node.height) ?? 240))
  const points: Point[] = (Array.isArray(node.data) ? node.data : []).flatMap((d) => {
    if (!d || typeof d !== 'object') return []
    const r = d as Record<string, unknown>
    const close = cardNum(r.close)
    if (close === undefined) return []
    const open = cardNum(r.open) ?? close
    return [{ open, close, high: cardNum(r.high) ?? Math.max(open, close), low: cardNum(r.low) ?? Math.min(open, close) }]
  })
  if (points.length === 0) {
    return (
      <Text variant="caption" tone="secondary">
        {t('chat.card.chartEmpty')}
      </Text>
    )
  }

  const min = Math.min(...points.map((p) => p.low))
  const max = Math.max(...points.map((p) => p.high))
  const span = max - min || 1
  const y = (v: number) => PAD + (1 - (v - min) / span) * (height - PAD * 2)
  const step = WIDTH / points.length
  const x = (i: number) => step * i + step / 2

  return (
    <figure className="flex flex-col gap-1" style={{ margin: 0 }}>
      {title ? (
        <figcaption>
          <Text variant="caption" style={SEMI_BOLD}>
            {title}
          </Text>
        </figcaption>
      ) : null}
      <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={title || t('chat.card.chart')} className="w-full" style={{ height: height / 2 }} preserveAspectRatio="none">
        {node.chart_type === 'candlestick' ? (
          points.map((p, i) => {
            const up = p.close >= p.open
            const color = up ? 'var(--sys-green)' : 'var(--sys-red)'
            const top = y(Math.max(p.open, p.close))
            return (
              <g key={i} stroke={color} fill={color}>
                <line x1={x(i)} x2={x(i)} y1={y(p.high)} y2={y(p.low)} strokeWidth={1} />
                <rect x={x(i) - step * 0.3} y={top} width={step * 0.6} height={Math.max(1, y(Math.min(p.open, p.close)) - top)} />
              </g>
            )
          })
        ) : (
          <>
            <path
              d={`M ${x(0)} ${height - PAD} ${points.map((p, i) => `L ${x(i)} ${y(p.close)}`).join(' ')} L ${x(points.length - 1)} ${height - PAD} Z`}
              fill="var(--tint)"
              opacity={0.15}
            />
            <path d={points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(p.close)}`).join(' ')} fill="none" stroke="var(--tint)" strokeWidth={2} />
          </>
        )}
      </svg>
    </figure>
  )
}
