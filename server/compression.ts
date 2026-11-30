import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib'

/**
 * 响应压缩。Bun.serve 自己不压，现网前面有 Cloudflare 边缘压一层，但「源站 → 边缘」这一段
 * 和不经边缘的直连（本地预览、Tailscale 内网）都是裸传：落地页首屏那一兆多的 JS 走到这里
 * 只剩三分之一。只压自己生成的文本（SSR 的 HTML、构建产物里的 JS / CSS / SVG / JSON），
 * `/api/*` 透传的上游响应不碰——那些可能是流式 SSE，而且边缘会处理。
 */
export type Encoding = 'br' | 'gzip'

const COMPRESSIBLE_TYPE = /^(?:text\/(?:html|css|plain|javascript|markdown|xml)|application\/(?:javascript|manifest\+json|json|xml)|image\/svg\+xml)/i
/** 小于这个数不值得压：头部的 Content-Encoding 比省下来的字节还贵。 */
const MIN_BYTES = 1024
/** 构建产物只在部署后压一次，可以用高档；HTML 每个请求都压，用低档换延迟。 */
const STATIC_BROTLI_QUALITY = 9
const DYNAMIC_BROTLI_QUALITY = 5

/** 解析 Accept-Encoding：返回「编码 → q 值」。q 缺省为 1，解析不了的参数忽略。 */
export function parseAcceptEncoding(header: string | null | undefined): Map<string, number> {
  const result = new Map<string, number>()
  if (!header) return result
  for (const part of header.split(',')) {
    const [token, ...params] = part.trim().split(';')
    const name = token?.trim().toLowerCase()
    if (!name) continue
    let quality = 1
    for (const param of params) {
      const [key, value] = param.trim().split('=')
      if (key?.trim().toLowerCase() !== 'q') continue
      const parsed = Number(value)
      if (!Number.isNaN(parsed)) quality = parsed
    }
    result.set(name, quality)
  }
  return result
}

/** br 优先（压得更小，现代浏览器都认），其次 gzip；都不接受就返回 null。 */
export function pickEncoding(header: string | null | undefined): Encoding | null {
  const accepted = parseAcceptEncoding(header)
  const qualityOf = (name: string) => {
    const explicit = accepted.get(name)
    if (explicit !== undefined) return explicit
    return accepted.get('*') ?? 0
  }
  if (qualityOf('br') > 0) return 'br'
  if (qualityOf('gzip') > 0) return 'gzip'
  return null
}

/** 自带 ArrayBuffer 的字节（不是 SharedArrayBuffer 视图）：BodyInit / BlobPart 只认这种。 */
type OwnBytes = Uint8Array<ArrayBuffer>

function brotli(data: Uint8Array, quality: number): OwnBytes {
  return new Uint8Array(brotliCompressSync(data, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: quality } }))
}

function gzip(data: Uint8Array): OwnBytes {
  return new Uint8Array(gzipSync(data, { level: 6 }))
}

function compress(data: Uint8Array, encoding: Encoding, quality: number): OwnBytes {
  return encoding === 'br' ? brotli(data, quality) : gzip(data)
}

interface HeadersLike {
  get(name: string): string | null
}

/** 动态响应只压 HTML：走到这一步的还有 /api 透传的 JSON / SSE 和代理文件，那些不归这里管。 */
const DYNAMIC_COMPRESSIBLE_TYPE = /^text\/html\b/i

function encodingFor(request: { method: string; headers: HeadersLike }, type: string, compressible: RegExp = COMPRESSIBLE_TYPE): Encoding | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  if (!compressible.test(type)) return null
  return pickEncoding(request.headers.get('accept-encoding'))
}

function encodedResponse(request: { method: string }, original: Response, body: OwnBytes, encoding: Encoding): Response {
  const headers = new Headers(original.headers)
  headers.delete('content-length')
  headers.set('content-encoding', encoding)
  headers.append('vary', 'Accept-Encoding')
  return new Response(request.method === 'HEAD' ? null : body, { status: original.status, statusText: original.statusText, headers })
}

interface StaticEntry {
  mtime: number
  encodings: Partial<Record<Encoding, OwnBytes>>
}

/** 构建产物的压缩结果按「路径 + 修改时间」放内存：部署一次只压一遍，进程重启自然失效。 */
const staticCache = new Map<string, StaticEntry>()

/** 静态文件：第一次访问时压好缓存起来，之后同一个部署内的请求直接给缓存。 */
export async function compressedStaticResponse(
  request: { method: string; headers: HeadersLike },
  file: ReturnType<typeof Bun.file>,
  headers: Record<string, string> = {},
  /** 缓存键，传 URL 路径即可；BunFile.name 在类型里可空，不适合当键。 */
  cacheKey = '',
): Promise<Response> {
  const plain = new Response(file, { headers })
  const encoding = encodingFor(request, file.type)
  if (!encoding) return plain
  const data = new Uint8Array(await file.arrayBuffer())
  if (data.byteLength < MIN_BYTES) {
    // file 被读了一遍不影响再作为 Response 的 body（BunFile 可重复读），直接复用最初那个。
    return new Response(file, { headers })
  }
  let entry = staticCache.get(cacheKey)
  if (!entry || entry.mtime !== file.lastModified) {
    entry = { mtime: file.lastModified, encodings: {} }
    staticCache.set(cacheKey, entry)
  }
  let body = entry.encodings[encoding]
  if (!body) {
    body = compress(data, encoding, STATIC_BROTLI_QUALITY)
    entry.encodings[encoding] = body
  }
  const encoded = encodedResponse(request, plain, body, encoding)
  encoded.headers.set('content-type', file.type)
  return encoded
}

/**
 * 动态响应（SSR 的 HTML）：整段读出来再压。只对 GET / HEAD、text/html、没有现成编码、
 * 不小于 MIN_BYTES 的 200 响应动手；读完发现不用压的，用读出来的字节重建一个同样的响应
 * （原来的 body 已经被消费掉了）。
 */
export async function withCompressedBody(request: { method: string; headers: HeadersLike }, response: Response): Promise<Response> {
  if (response.status !== 200 || response.body === null) return response
  const type = response.headers.get('content-type') ?? ''
  const encoding = encodingFor(request, type, DYNAMIC_COMPRESSIBLE_TYPE)
  if (!encoding || response.headers.has('content-encoding')) return response
  const declared = Number(response.headers.get('content-length') ?? Number.NaN)
  if (!Number.isNaN(declared) && declared < MIN_BYTES) return response
  const data = new Uint8Array(await response.arrayBuffer())
  const passthrough = () =>
    new Response(request.method === 'HEAD' ? null : data, { status: response.status, statusText: response.statusText, headers: response.headers })
  if (data.byteLength < MIN_BYTES) return passthrough()
  const body = compress(data, encoding, DYNAMIC_BROTLI_QUALITY)
  if (body.byteLength >= data.byteLength) return passthrough()
  return encodedResponse(request, response, body, encoding)
}
