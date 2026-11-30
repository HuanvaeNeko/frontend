import snapshot from './fallback.json'
import type { LatestRelease } from './types'

/** 仓库里带的快照（scripts/releases/snapshot.ts 生成）。只有服务端既连不上 GitHub、又没有缓存时才用。 */
export function fallbackRelease(): LatestRelease {
  return {
    tag: snapshot.tag,
    version: snapshot.version,
    publishedAt: snapshot.publishedAt,
    htmlUrl: snapshot.htmlUrl,
    notes: snapshot.notes,
    assets: snapshot.assets.map((asset) => ({
      name: asset.name,
      url: asset.url,
      size: asset.size,
      downloads: asset.downloads,
      digest: asset.digest,
      createdAt: asset.createdAt,
    })),
    fetchedAt: snapshot.fetchedAt,
    source: 'fallback',
  }
}
