// 把 GitHub 最新发布抓成仓库里的快照（src/lib/releases/fallback.json）。
// 线上拿不到 GitHub 数据时下载页靠它兜底，所以发版后跑一次：
//   bun run scripts/releases/snapshot.ts
import { normalizeGitHubRelease } from '../../src/lib/releases/normalize'

const API = 'https://api.github.com/repos/huanwei520/Huanvae-Chat-App/releases/latest'
const OUT = new URL('../../src/lib/releases/fallback.json', import.meta.url)

const response = await fetch(API, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000) })
if (!response.ok) throw new Error(`GitHub ${response.status}`)
const release = normalizeGitHubRelease(await response.json(), new Date('2026-11-30T00:00:00Z'))
if (!release) throw new Error('无法解析发布数据')
const fallback = { ...release, source: 'fallback' as const }
await Bun.write(OUT, `${JSON.stringify(fallback, null, 2)}\n`)
console.log(`写入 ${OUT.pathname}：${fallback.tag}，${fallback.assets.length} 个安装包`)
