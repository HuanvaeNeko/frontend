/**
 * 构建期工具：推导 Service Worker **安装时**要 precache 的「应用外壳」chunk 集合。
 *
 * 背景（2026-11 落地页体积治理）：此前 vite-plugin-pwa 把 build/client 下全部 js/css
 * 都塞进 self.__WB_MANIFEST（157 个文件 / 3.7 MB），而 SW 规范要求安装事件里所有
 * precache 请求都成功才算 installed——桌面裸连要 18–26 s，移动端限速 25 s 还卡在
 * installing；可首页自己只用到其中不到三分之一，剩下全是登录后才会懒加载的业务 chunk。
 * 现在安装期只 precache 外壳：entry.client 及其**静态 import 闭包**（React、react-dom、
 * react-router 运行时等）+ 路由清单 assets/manifest-<version>.js + 全部 css。其余 chunk
 * 由页面按需加载，sw.ts 里 static-resources 运行时路由（StaleWhileRevalidate）边用边缓存。
 *
 * 为什么放在构建期、而不是在 sw.ts 里按文件名过滤：sw.ts 在运行时只看得到一串文件名，
 * 看不出 chunk 之间的静态 import 关系；按文件名前缀写白名单又会在打包器调整 chunk
 * 切分/命名时静默失效（components-*.js 实际是 React + react-router 核心，不是 UI 套件，
 * 光看名字就会判错）。Vite 的 .vite/manifest.json 记录了每个 chunk 的 imports（静态
 * import 的 chunk key 列表），是唯一可靠的来源。
 *
 * 时序（踩过坑，改之前先读）：Vite 8 的 closeBundle 钩子是按「环境」各自跑的——
 * vite-plugin-pwa 的 closeBundle 会在 client 环境打完包后立刻跑一次，那时 SSR 环境
 * 还没开始，而 assets/manifest-<version>.js 是 SSR 环境在加载 react-router 的虚拟
 * 清单模块时才写进 build/client 的（@react-router/dev generateReactRouterManifestsForBuild），
 * 所以第一次跑时 precache 清单里根本没有它；SSR 环境打完包后 closeBundle 再跑一次，
 * 这一次清单才完整，产出的 sw.js 覆盖前一次。这就是为什么下面找不到路由清单时只
 * 记 warning 不抛错，而由 vite.config.ts 在整个 buildApp 结束后断言最终 sw.js 里有它。
 *
 * @react-router/dev 自己也开启 build.manifest 读这份文件来生成路由清单，读完会删掉它
 * （cleanViteManifests），除非用户配置里显式写了 build.manifest === true——
 * vite.config.ts 里那一行就是为此；删回去由 vite.config.ts 里 buildApp 末尾的钩子
 * 负责，免得这份带源码路径的清单被当成静态文件对外提供。
 *
 * 这个模块是纯函数（不碰 fs），由 vite.config.ts 的 manifestTransforms 调用；单测见
 * src/app/__tests__/swPrecacheShell.test.ts。它绝不能被 sw.ts import——SW 里不需要也
 * 不该有构建期代码。
 */

/** Vite manifest 里每个 chunk 用得到的字段（只声明用到的，不依赖 vite 内部类型） */
export interface ViteManifestChunk {
  /** 产物文件名，相对 outDir，例如 assets/entry.client-abc123.js */
  file: string
  /** 源模块路径（相对 root）；部分条目（纯 css）没有 */
  src?: string
  isEntry?: boolean
  /** 动态 import 产生的入口不算「客户端入口」 */
  isDynamicEntry?: boolean
  /** 静态 import 的 chunk key 列表（manifest 顶层对象的 key） */
  imports?: string[]
}
export type ViteManifest = Record<string, ViteManifestChunk>

/** workbox-build 产出的 precache 条目（manifestTransforms 的输入形态） */
export interface PrecacheManifestEntry {
  url: string
  revision: string | null
}

/**
 * React Router 的客户端入口文件名（appDirectory/entry.client.tsx，见 react-router.config.ts）。
 * manifest 里它的 key 就是相对 root 的路径 `src/app/entry.client.tsx`；RR 的各个路由
 * 也都是 isEntry，但 key 带着 `?__react-router-build-client-route` 后缀，不会误中。
 */
const CLIENT_ENTRY_NAME = /^entry\.client\.tsx?$/

/**
 * React Router 浏览器端路由清单。它不是 Vite 的 chunk（RR 在客户端构建结束后用
 * writeFile 直接落盘，不在 .vite/manifest.json 里），只能按文件名在 precache 清单里找。
 * 与 sw.ts 里 BUILD_VERSION 的推导用的是同一个正则：页面靠 GET_VERSION 拿到这个
 * version 来判断「这个 SW 是不是我这次构建的」（ServiceWorkerUpdater.tsx），所以它
 * 必须留在 precache 里。
 */
export const ROUTER_MANIFEST_URL = /(?:^|\/)assets\/manifest-([\w-]+)\.js$/

/** 外壳由哪些文件组成（日志用）；routerManifest 为 null 表示这一轮 precache 清单里还没有路由清单（见顶部时序说明） */
export interface AppShellFiles {
  entry: string
  staticImports: string[]
  routerManifest: string | null
  css: string[]
}

export interface AppShellSelection<T extends PrecacheManifestEntry = PrecacheManifestEntry> {
  /** 进安装期 precache 的条目（原样返回输入里的对象——url/revision/size 都不动，顺序也沿用输入顺序） */
  shell: T[]
  /** 不进 precache、留给运行时缓存的条目（日志用） */
  runtime: T[]
  files: AppShellFiles
}

function basename(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1)
}

/**
 * 从 Vite manifest 推导客户端入口的静态 import 闭包（含入口自身），返回产物文件名。
 * 任何一环缺失都直接抛：外壳少一个 chunk 等于离线Shell 白装，不能静默降级。
 */
export function clientEntryClosure(viteManifest: ViteManifest): { entry: string; imports: string[] } {
  const entries = Object.entries(viteManifest).filter(
    ([key, chunk]) => chunk.isEntry === true && chunk.isDynamicEntry !== true && CLIENT_ENTRY_NAME.test(basename(chunk.src ?? key)),
  )
  if (entries.length !== 1) {
    throw new Error(
      `[swPrecacheShell] .vite/manifest.json 里应恰好有一个 entry.client 入口，实际找到 ${entries.length} 个：` +
        entries.map(([key]) => key).join(', ') +
        '。SW precache 清单无法生成，构建中止。',
    )
  }
  const [entryKey] = entries[0]
  const entry = viteManifest[entryKey]
  const files: string[] = [entry.file]
  const seen = new Set<string>([entryKey])
  const visit = (key: string) => {
    const chunk = viteManifest[key]
    if (!chunk) throw new Error(`[swPrecacheShell] .vite/manifest.json 里找不到 imports 指向的 chunk「${key}」`)
    if (seen.has(key)) return
    seen.add(key)
    files.push(chunk.file)
    for (const next of chunk.imports ?? []) visit(next)
  }
  for (const key of entry.imports ?? []) visit(key)
  return { entry: entry.file, imports: files.slice(1) }
}

/**
 * 把 workbox 的完整 precache 清单裁成应用外壳。
 *
 * 外壳 = entry.client 静态闭包 ∪ assets/manifest-<version>.js ∪ 全部 css。
 * 闭包里的文件不在 workbox 清单里（globPatterns 被改窄）直接抛——那意味着离线外壳
 * 不完整。路由清单找不到则返回 null、不抛：vite-plugin-pwa 的 closeBundle 在 client
 * 环境打完包就会先跑一次，那时 SSR 环境还没把 assets/manifest-<version>.js 写出来
 * （见顶部时序说明），由后一轮覆盖；最终 sw.js 里有没有它，交给 vite.config.ts 在
 * buildApp 结束后断言。路由清单多于一个仍然抛：说明构建目录没清干净，没法判断哪个
 * 是这次的。
 */
export function selectAppShell<T extends PrecacheManifestEntry>(viteManifest: ViteManifest, wbManifest: T[]): AppShellSelection<T> {
  const closure = clientEntryClosure(viteManifest)
  const byUrl = new Map(wbManifest.map((e) => [e.url, e]))

  const wanted = new Set<string>([closure.entry, ...closure.imports])
  const missing = [...wanted].filter((file) => !byUrl.has(file))
  if (missing.length > 0) {
    throw new Error(
      `[swPrecacheShell] entry.client 静态闭包里的文件不在 precache 清单中（globPatterns 覆盖不到？）：${missing.join(', ')}`,
    )
  }

  const routerManifests = wbManifest.filter((e) => ROUTER_MANIFEST_URL.test(e.url))
  if (routerManifests.length > 1) {
    throw new Error(
      `[swPrecacheShell] precache 清单里出现了 ${routerManifests.length} 个 assets/manifest-<version>.js（应恰好 1 个）：${routerManifests.map((e) => e.url).join(', ')}。构建目录没清干净？`,
    )
  }
  const routerManifest = routerManifests[0]?.url ?? null
  if (routerManifest) wanted.add(routerManifest)

  const css = wbManifest.filter((e) => e.url.endsWith('.css')).map((e) => e.url)
  for (const file of css) wanted.add(file)

  const shell = wbManifest.filter((e) => wanted.has(e.url))
  const runtime = wbManifest.filter((e) => !wanted.has(e.url))
  return {
    shell,
    runtime,
    files: { entry: closure.entry, staticImports: closure.imports, routerManifest, css },
  }
}

/** 给构建日志用的一行摘要 */
export function describeAppShell(selection: AppShellSelection): string {
  const { files } = selection
  return [
    `app shell precache: ${selection.shell.length} 个文件（${selection.runtime.length} 个留给运行时缓存）`,
    `  entry: ${files.entry}`,
    `  static imports (${files.staticImports.length}): ${files.staticImports.join(', ')}`,
    `  router manifest: ${files.routerManifest ?? '（这一轮清单里还没有，等 SSR 环境打完包的后一轮）'}`,
    `  css (${files.css.length}): ${files.css.join(', ')}`,
  ].join('\n')
}
