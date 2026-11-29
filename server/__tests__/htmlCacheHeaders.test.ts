// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { withHtmlCacheHeaders } from '../htmlCacheHeaders'

function htmlResponse(init: ResponseInit = {}, body = '<!doctype html><title>Huanvae Chat</title>') {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' }, ...init })
}

describe('withHtmlCacheHeaders', () => {
  describe('落地页 HTML（GET / 与 /downloads，200，text/html）：加 Cache-Control: no-cache', () => {
    it('GET / 加上 no-cache，正文与状态码原样保留', () => {
      const res = htmlResponse()
      const out = withHtmlCacheHeaders('GET', '/', res)

      expect(out.headers.get('Cache-Control')).toBe('no-cache')
      expect(out.status).toBe(200)
      expect(out.headers.get('Content-Type')).toBe('text/html')
    })

    it('GET /downloads 同样加上 no-cache', () => {
      const out = withHtmlCacheHeaders('GET', '/downloads', htmlResponse())
      expect(out.headers.get('Cache-Control')).toBe('no-cache')
    })

    it('HEAD / 也加上（RFC 9110：HEAD 应带回与 GET 相同的头；curl -I 与监控都是 HEAD）', () => {
      const out = withHtmlCacheHeaders('HEAD', '/', htmlResponse())
      expect(out.headers.get('Cache-Control')).toBe('no-cache')
      expect(withHtmlCacheHeaders('HEAD', '/downloads', htmlResponse()).headers.get('Cache-Control')).toBe('no-cache')
    })

    it('Content-Type 带 charset（SSR 产物常见形式）也算 text/html', () => {
      const out = withHtmlCacheHeaders('GET', '/', htmlResponse({ headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
      expect(out.headers.get('Cache-Control')).toBe('no-cache')
    })

    it('Content-Type 大小写不敏感', () => {
      const out = withHtmlCacheHeaders('GET', '/', htmlResponse({ headers: { 'Content-Type': 'Text/HTML' } }))
      expect(out.headers.get('Cache-Control')).toBe('no-cache')
    })

    it('不改动传入的 Response：返回新实例，原响应头里没有 Cache-Control', () => {
      const res = htmlResponse({ headers: { 'Content-Type': 'text/html', 'X-Custom': 'keep-me' } })
      const out = withHtmlCacheHeaders('GET', '/', res)

      expect(out).not.toBe(res)
      expect(res.headers.get('Cache-Control')).toBeNull()
      expect(out.headers.get('X-Custom')).toBe('keep-me')
    })

    it('不加 ETag：没有校验器时浏览器的 no-cache 就是普通 GET，正好命中 Cloudflare 边缘缓存', () => {
      const out = withHtmlCacheHeaders('GET', '/', htmlResponse())
      expect(out.headers.has('ETag')).toBe(false)
      expect(out.headers.has('Last-Modified')).toBe(false)
    })
  })

  describe('其他响应：原样返回同一个 Response，不加任何头', () => {
    it('/api/session 这类 JSON（即使 200）', () => {
      const res = new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } })
      expect(withHtmlCacheHeaders('GET', '/api/session', res)).toBe(res)
    })

    it('/sw.js 这类 JS', () => {
      const res = new Response('self.addEventListener("fetch",()=>{})', { headers: { 'Content-Type': 'application/javascript' } })
      expect(withHtmlCacheHeaders('GET', '/sw.js', res)).toBe(res)
    })

    it('404 的 text/html 错误页', () => {
      const notFound = () => htmlResponse({ status: 404 }, '<h1>Not Found</h1>')
      expect(withHtmlCacheHeaders('GET', '/', notFound()).headers.has('Cache-Control')).toBe(false)
      expect(withHtmlCacheHeaders('GET', '/downloads', notFound()).headers.has('Cache-Control')).toBe(false)
    })

    it('500 的 text/html 错误页', () => {
      const res = htmlResponse({ status: 500 })
      expect(withHtmlCacheHeaders('GET', '/', res)).toBe(res)
    })

    it('304 这种非 200 状态', () => {
      const res = new Response(null, { status: 304, headers: { 'Content-Type': 'text/html' } })
      expect(withHtmlCacheHeaders('GET', '/', res)).toBe(res)
    })

    it('POST / 这类会改变状态的方法不加', () => {
      const res = htmlResponse()
      for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
        expect(withHtmlCacheHeaders(method, '/', res)).toBe(res)
      }
    })

    it('/downloads/x、//、/downloads/ 这类相似路径不算落地页', () => {
      for (const path of ['/downloads/x', '//', '/downloads/', '/download']) {
        const res = htmlResponse()
        expect(withHtmlCacheHeaders('GET', path, res)).toBe(res)
      }
    })

    it('/app/login 这类登录后页面的 200 text/html 外壳（带用户态，不能进共享缓存）', () => {
      const res = htmlResponse()
      expect(withHtmlCacheHeaders('GET', '/app/login', res)).toBe(res)
    })

    it('带 Set-Cookie 的 200 text/html（哪怕路径是 /）', () => {
      const res = htmlResponse({ headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'hv_session=abc; Path=/; HttpOnly' } })
      expect(withHtmlCacheHeaders('GET', '/', res)).toBe(res)
    })

    it('没有 Content-Type 的 200', () => {
      const res = new Response('<html></html>', { status: 200 })
      expect(withHtmlCacheHeaders('GET', '/', res)).toBe(res)
    })
  })

  describe('上游已显式给出 Cache-Control 时不覆盖', () => {
    it.each(['no-store', 'public, max-age=60', 'private, max-age=0'])('已有 %s → 保持不变', (value) => {
      const res = htmlResponse({ headers: { 'Content-Type': 'text/html', 'Cache-Control': value } })
      const out = withHtmlCacheHeaders('GET', '/', res)
      expect(out).toBe(res)
      expect(out.headers.get('Cache-Control')).toBe(value)
    })
  })
})
