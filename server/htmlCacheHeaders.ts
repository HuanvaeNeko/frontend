/**
 * SSR 落地页 HTML 的浏览器缓存头（`/` 与 `/downloads`）。
 *
 * 背景：生产环境的文档响应原本没有任何 Cache-Control / ETag / Set-Cookie，
 * 浏览器只能靠启发式过期（通常按 Last-Modified 的 10% 估算）决定要不要复用本地副本，
 * 而我们既没有 Last-Modified 也没有 ETag——也就是完全不可控。
 *
 * 选 `no-cache` 的原因：
 * - 它允许浏览器（以及 bfcache）保存副本，但每次导航都必须先向服务器确认。
 *   我们不发 ETag / Last-Modified，所以"确认"就是一次普通的 GET；而 Cloudflare 边缘
 *   缓存规则（zone huanvae.cn，规则名 huanvae-landing-html）会直接用缓存副本应答，
 *   浏览器拿到的仍是最多 10 分钟前的版本，不会打回源站。
 * - 不用 `no-store`：那会禁掉 bfcache，让"后退"重新走一遍完整加载。
 * - 不用 `max-age=N`：HTML 里引用的是带 hash 的 /assets/ chunk，镜像一更新旧 chunk
 *   就没了，只要浏览器还在用缓存的旧 HTML 就会 404 / 白屏。no-cache 保证部署 +
 *   purge 之后新 HTML 立刻生效。
 *
 * 边界（每一条都有测试）：只认 GET / HEAD、精确路径、200、text/html、无 Set-Cookie；
 * 上游已经显式给了 Cache-Control 时不改。
 *
 * 实现为纯函数、单独成文件：server/index.ts 顶层有 Bun.serve / 动态 import 等副作用，
 * vitest 不能直接 import 它；Dockerfile 会整体拷贝 ./server 目录，所以这个文件会随镜像发布。
 */

/** 允许加缓存头的落地页路径（精确匹配，不含查询串）。 */
const HTML_CACHE_PATHS: ReadonlySet<string> = new Set(['/', '/downloads'])

export function withHtmlCacheHeaders(method: string, pathname: string, res: Response): Response {
  // HEAD 按 RFC 9110 §9.3.2 应带回与 GET 相同的响应头（curl -I、可用性监控都是 HEAD）
  if (method !== 'GET' && method !== 'HEAD') return res
  if (!HTML_CACHE_PATHS.has(pathname)) return res
  if (res.status !== 200) return res
  // SSR 产物是 text/html（Bun.serve 可能带或不带 charset，用前缀匹配两者都覆盖）
  const contentType = res.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('text/html')) return res
  // 带 Set-Cookie 的响应是针对单个用户的，绝不能进任何共享缓存
  if (res.headers.has('set-cookie')) return res
  // 上游已显式声明策略时不覆盖
  if (res.headers.has('cache-control')) return res

  const headers = new Headers(res.headers)
  headers.set('Cache-Control', 'no-cache')
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}
