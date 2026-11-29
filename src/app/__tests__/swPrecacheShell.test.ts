import { describe, expect, it } from 'vitest'
import {
  ROUTER_MANIFEST_URL,
  clientEntryClosure,
  describeAppShell,
  selectAppShell,
  type PrecacheManifestEntry,
  type ViteManifest,
} from '../swPrecacheShell'

/**
 * 构建期裁 precache 清单的纯函数（vite.config.ts 的 manifestTransforms 调用）。
 * fixture 仿照真实 .vite/manifest.json 的形态：客户端入口按 src 文件名识别（RR 的路由条目
 * 也是 isEntry，但 key 带 ?__react-router-build-client-route、src 不是 entry.client）；
 * 静态 import 用 chunk key 引用；懒加载 chunk 只会出现在别的条目里。
 */
const viteManifest: ViteManifest = {
  'src/app/entry.client.tsx': {
    file: 'assets/entry.client-aaa.js',
    src: 'src/app/entry.client.tsx',
    isEntry: true,
    imports: ['_components', '_react-dom'],
  },
  _components: { file: 'assets/components-bbb.js', imports: ['_rolldown_runtime'] },
  '_react-dom': { file: 'assets/react-dom-ccc.js', imports: [] },
  _rolldown_runtime: { file: 'assets/rolldown-runtime-ddd.js' },
  'src/app/routes/home.tsx?__react-router-build-client-route': {
    file: 'assets/home-eee.js',
    src: 'src/app/routes/home.tsx',
    isEntry: true,
    imports: ['_components'],
  },
  'src/app/routes/app-shell.tsx?__react-router-build-client-route': {
    file: 'assets/app-shell-fff.js',
    src: 'src/app/routes/app-shell.tsx',
    isEntry: true,
    imports: ['_components'],
  },
  'src/features/chat/pages/ChatPage.tsx': { file: 'assets/ChatPage-ggg.js', isEntry: true, isDynamicEntry: true },
}

/** 仿照 workbox-build 给 manifestTransforms 的输入：按 glob 扫出来的全部 js/css，顺序按文件名 */
const wbManifest: PrecacheManifestEntry[] = [
  { url: 'assets/app-shell-fff.js', revision: null },
  { url: 'assets/backdropScene-999.js', revision: null },
  { url: 'assets/components-bbb.js', revision: null },
  { url: 'assets/entry.client-aaa.js', revision: null },
  { url: 'assets/globals-xyz.css', revision: null },
  { url: 'assets/home-eee.js', revision: null },
  { url: 'assets/manifest-a8273ccb.js', revision: null },
  { url: 'assets/react-dom-ccc.js', revision: null },
  { url: 'assets/rolldown-runtime-ddd.js', revision: null },
]
const urls = (entries: PrecacheManifestEntry[]) => entries.map((e) => e.url)

function invariant(value: unknown): asserts value {
  if (!value) throw new Error('fixture 不完整')
}

describe('ROUTER_MANIFEST_URL', () => {
  it('匹配 assets/manifest-<version>.js（带不带前导斜杠都行），不匹配 PWA 的 manifest.json', () => {
    expect(ROUTER_MANIFEST_URL.exec('assets/manifest-a8273ccb.js')?.[1]).toBe('a8273ccb')
    expect(ROUTER_MANIFEST_URL.exec('/assets/manifest-43f9b3bf.js')?.[1]).toBe('43f9b3bf')
    expect(ROUTER_MANIFEST_URL.test('assets/manifest.json')).toBe(false)
    expect(ROUTER_MANIFEST_URL.test('manifest-a8273ccb.js')).toBe(false)
  })
})

describe('clientEntryClosure', () => {
  it('从 entry.client 出发广度优先沿静态 imports 收集 chunk（含入口自身），不碰路由条目和懒加载 chunk', () => {
    expect(clientEntryClosure(viteManifest)).toEqual({
      entry: 'assets/entry.client-aaa.js',
      imports: ['assets/components-bbb.js', 'assets/rolldown-runtime-ddd.js', 'assets/react-dom-ccc.js'],
    })
  })

  it('没有 entry.client 入口就抛（清单形态变了不能静默产出空外壳）', () => {
    const rest: ViteManifest = { ...viteManifest }
    delete rest['src/app/entry.client.tsx']
    expect(() => clientEntryClosure(rest)).toThrow(/应恰好有一个 entry\.client 入口，实际找到 0 个/)
  })

  it('入口多于一个也抛', () => {
    const doubled: ViteManifest = {
      ...viteManifest,
      'src/other/entry.client.ts': { file: 'assets/entry.client-zzz.js', src: 'src/other/entry.client.ts', isEntry: true },
    }
    expect(() => clientEntryClosure(doubled)).toThrow(/实际找到 2 个：src\/app\/entry\.client\.tsx, src\/other\/entry\.client\.ts/)
  })

  it('imports 指向的 key 不在清单里就抛', () => {
    const broken: ViteManifest = { ...viteManifest, 'src/app/entry.client.tsx': { ...viteManifest['src/app/entry.client.tsx'], imports: ['_ghost'] } }
    expect(() => clientEntryClosure(broken)).toThrow(/找不到 imports 指向的 chunk「_ghost」/)
  })

  it('循环引用不会死循环', () => {
    const cyclic: ViteManifest = {
      'src/app/entry.client.tsx': { file: 'assets/entry.client-aaa.js', src: 'src/app/entry.client.tsx', isEntry: true, imports: ['_a'] },
      _a: { file: 'assets/a.js', imports: ['_b'] },
      _b: { file: 'assets/b.js', imports: ['_a'] },
    }
    expect(clientEntryClosure(cyclic)).toEqual({ entry: 'assets/entry.client-aaa.js', imports: ['assets/a.js', 'assets/b.js'] })
  })
})

describe('selectAppShell', () => {
  it('外壳 = 入口闭包 + 路由清单 + 全部 css；其余留给运行时缓存；保持输入顺序', () => {
    const selection = selectAppShell(viteManifest, wbManifest)
    expect(urls(selection.shell)).toEqual([
      'assets/components-bbb.js',
      'assets/entry.client-aaa.js',
      'assets/globals-xyz.css',
      'assets/manifest-a8273ccb.js',
      'assets/react-dom-ccc.js',
      'assets/rolldown-runtime-ddd.js',
    ])
    expect(urls(selection.runtime)).toEqual(['assets/app-shell-fff.js', 'assets/backdropScene-999.js', 'assets/home-eee.js'])
    expect(selection.files).toEqual({
      entry: 'assets/entry.client-aaa.js',
      staticImports: ['assets/components-bbb.js', 'assets/rolldown-runtime-ddd.js', 'assets/react-dom-ccc.js'],
      routerManifest: 'assets/manifest-a8273ccb.js',
      css: ['assets/globals-xyz.css'],
    })
    // 外壳 + 运行时 = 输入全集，不多不少
    expect(selection.shell.length + selection.runtime.length).toBe(wbManifest.length)
  })

  it('shell 条目就是输入里那个对象（url/revision 原样，workbox 靠 revision 做完整性校验）', () => {
    const withRevision = wbManifest.map((e) => (e.url.endsWith('.css') ? { url: e.url, revision: 'abc' } : e))
    const cssEntry = withRevision.find((e) => e.url.endsWith('.css'))
    invariant(cssEntry)
    const shellCss = selectAppShell(viteManifest, withRevision).shell.find((e) => e.url.endsWith('.css'))
    expect(shellCss).toBe(cssEntry)
    expect(shellCss?.revision).toBe('abc')
  })

  it('清单里还没有路由清单（client 环境那一轮 closeBundle）时不抛，routerManifest 为 null', () => {
    const firstRound = wbManifest.filter((e) => !ROUTER_MANIFEST_URL.test(e.url))
    const selection = selectAppShell(viteManifest, firstRound)
    expect(selection.files.routerManifest).toBeNull()
    expect(urls(selection.shell)).not.toContain('assets/manifest-a8273ccb.js')
    expect(describeAppShell(selection)).toContain('这一轮清单里还没有')
  })

  it('路由清单多于一个就抛（构建目录没清干净）', () => {
    const doubled = [...wbManifest, { url: 'assets/manifest-00000000.js', revision: null }]
    expect(() => selectAppShell(viteManifest, doubled)).toThrow(/出现了 2 个 assets\/manifest-<version>\.js/)
  })

  it('入口闭包里有文件不在 precache 清单里（globPatterns 被改窄）就抛', () => {
    const narrowed = wbManifest.filter((e) => e.url !== 'assets/rolldown-runtime-ddd.js')
    expect(() => selectAppShell(viteManifest, narrowed)).toThrow(/assets\/rolldown-runtime-ddd\.js/)
  })

  it('没有 css 时 css 列表为空，外壳只有 js', () => {
    const noCss = wbManifest.filter((e) => !e.url.endsWith('.css'))
    expect(selectAppShell(viteManifest, noCss).files.css).toEqual([])
  })
})

describe('describeAppShell', () => {
  it('汇报外壳/运行时文件数与各组成部分', () => {
    const text = describeAppShell(selectAppShell(viteManifest, wbManifest))
    expect(text).toContain('app shell precache: 6 个文件（3 个留给运行时缓存）')
    expect(text).toContain('entry: assets/entry.client-aaa.js')
    expect(text).toContain('static imports (3): assets/components-bbb.js, assets/rolldown-runtime-ddd.js, assets/react-dom-ccc.js')
    expect(text).toContain('router manifest: assets/manifest-a8273ccb.js')
    expect(text).toContain('css (1): assets/globals-xyz.css')
  })
})
