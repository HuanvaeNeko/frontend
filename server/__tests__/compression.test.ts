// @vitest-environment node
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { parseAcceptEncoding, pickEncoding, withCompressedBody } from '../compression'

const BIG_HTML = `<!doctype html><html><head><title>Huanvae Chat</title></head><body>${'<p>内容</p>'.repeat(400)}</body></html>`

function html(extraHeaders: Record<string, string> = {}, body: BodyInit = BIG_HTML) {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/html', ...extraHeaders } })
}

function request(method: string, acceptEncoding?: string) {
  return { method, headers: { get: (name: string) => (name.toLowerCase() === 'accept-encoding' ? (acceptEncoding ?? null) : null) } }
}

describe('Accept-Encoding 协商', () => {
  it('br 优先，其次 gzip，都不接受返回 null', () => {
    expect(pickEncoding('gzip, deflate, br, zstd')).toBe('br')
    expect(pickEncoding('gzip, deflate')).toBe('gzip')
    expect(pickEncoding(null)).toBeNull()
    expect(pickEncoding('identity')).toBeNull()
  })

  it('q=0 表示拒绝；显式的 0 不能被 * 覆盖', () => {
    expect(pickEncoding('br;q=0, gzip')).toBe('gzip')
    expect(pickEncoding('br;q=0, gzip;q=0, *')).toBeNull()
    expect(pickEncoding('*;q=0.5')).toBe('br')
    expect(pickEncoding('BR')).toBe('br')
  })

  it('解析出每个编码的 q 值，坏参数忽略', () => {
    const parsed = parseAcceptEncoding('gzip;q=0.3, br ; Q=abc, zstd')
    expect(parsed.get('gzip')).toBe(0.3)
    expect(parsed.get('br')).toBe(1)
    expect(parsed.get('zstd')).toBe(1)
    expect(parseAcceptEncoding(undefined).size).toBe(0)
  })
})

describe('withCompressedBody：SSR 的 HTML', () => {
  it('接受 br 就压成 br，解压后与原文一致，头都保留', async () => {
    const res = html({ 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
    const out = await withCompressedBody(request('GET', 'br'), res)
    expect(out.headers.get('content-encoding')).toBe('br')
    expect(out.headers.get('vary')).toBe('Accept-Encoding')
    expect(out.headers.get('cache-control')).toBe('no-cache')
    expect(out.headers.get('x-content-type-options')).toBe('nosniff')
    expect(out.headers.get('content-type')).toBe('text/html')
    expect(out.headers.get('content-length')).toBeNull()
    const decoded = brotliDecompressSync(new Uint8Array(await out.arrayBuffer())).toString('utf8')
    expect(decoded).toBe(BIG_HTML)
  })

  it('只接受 gzip 时压成 gzip', async () => {
    const out = await withCompressedBody(request('GET', 'gzip'), html())
    expect(out.headers.get('content-encoding')).toBe('gzip')
    expect(gunzipSync(new Uint8Array(await out.arrayBuffer())).toString('utf8')).toBe(BIG_HTML)
  })

  it('不接受压缩的客户端拿到原文', async () => {
    for (const encoding of [undefined, 'identity', 'br;q=0']) {
      const out = await withCompressedBody(request('GET', encoding), html())
      expect(out.headers.has('content-encoding'), String(encoding)).toBe(false)
      expect(await out.text()).toBe(BIG_HTML)
    }
  })

  it('只处理 GET / HEAD', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const out = await withCompressedBody(request(method, 'br'), html())
      expect(out.headers.has('content-encoding'), method).toBe(false)
      expect(await out.text()).toBe(BIG_HTML)
    }
  })

  it('透传类型不压：JSON 接口、SSE 流、下载文件', async () => {
    for (const type of ['application/json', 'text/event-stream', 'application/octet-stream', 'image/png']) {
      const res = new Response(BIG_HTML, { headers: { 'Content-Type': type } })
      const out = await withCompressedBody(request('GET', 'br'), res)
      expect(out.headers.has('content-encoding'), type).toBe(false)
    }
  })

  it('已经带编码的响应原对象返回', async () => {
    const precompressed = html({ 'Content-Encoding': 'zstd' })
    expect(await withCompressedBody(request('GET', 'br'), precompressed)).toBe(precompressed)
  })

  it('小于阈值的正文原样返回', async () => {
    const small = await withCompressedBody(request('GET', 'br'), html({}, '<p>小</p>'))
    expect(small.headers.has('content-encoding')).toBe(false)
    expect(await small.text()).toBe('<p>小</p>')
  })

  it('声明了很短的 Content-Length 时不去读正文', async () => {
    const short = new Response('<p>小</p>', { headers: { 'Content-Type': 'text/html', 'Content-Length': '11' } })
    expect(await withCompressedBody(request('GET', 'br'), short)).toBe(short)
  })

  it('非 200 状态不压', async () => {
    const notFound = new Response(BIG_HTML, { status: 404, headers: { 'Content-Type': 'text/html' } })
    expect((await withCompressedBody(request('GET', 'br'), notFound)).headers.has('content-encoding')).toBe(false)
    const noContent = new Response(null, { status: 204 })
    expect(await withCompressedBody(request('GET', 'br'), noContent)).toBe(noContent)
  })

  it('已有的 Vary 追加而不是覆盖', async () => {
    const out = await withCompressedBody(request('GET', 'br'), html({ Vary: 'Cookie' }))
    expect(out.headers.get('vary')).toBe('Cookie, Accept-Encoding')
  })

  it('HEAD 带回同样的头但不带正文', async () => {
    const out = await withCompressedBody(request('HEAD', 'br'), html())
    expect(out.headers.get('content-encoding')).toBe('br')
    expect(await out.text()).toBe('')
  })

  it('压完反而更大的内容按原文返回', async () => {
    // 固定种子的伪随机字节：高熵，brotli 压不小
    let seed = 20261130
    const noise = new Uint8Array(4096)
    for (let i = 0; i < noise.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      noise[i] = seed >>> 24
    }
    const out = await withCompressedBody(request('GET', 'br'), html({}, noise))
    expect(out.headers.has('content-encoding')).toBe(false)
    expect(new Uint8Array(await out.arrayBuffer())).toEqual(noise)
  })
})
