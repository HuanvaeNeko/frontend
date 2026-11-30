/** 下载页 / 首页下载条用的「最新一个发布」的数据形状，和 GitHub API 的原始返回解耦。 */
export type ReleasePlatform = 'windows' | 'mac' | 'linux' | 'android'

/** 访客所在的平台。ios / unknown 没有（或暂时没有）客户端，下载页会把它们引到网页版。 */
export type DetectedPlatform = ReleasePlatform | 'ios' | 'unknown'

export interface ReleaseAsset {
  name: string
  url: string
  size: number
  downloads: number
  /** GitHub 2025 起给资产带的 `sha256:…` 摘要；老发布没有就是 null */
  digest: string | null
  createdAt: string | null
}

export interface LatestRelease {
  tag: string
  /** 去掉前导 v 的版本号，给界面显示用 */
  version: string
  publishedAt: string | null
  htmlUrl: string
  notes: string
  assets: ReleaseAsset[]
  fetchedAt: string
  /** github = 这次真拿到了；cache = GitHub 暂时不通，用的上次成功结果；fallback = 连缓存都没有，用的仓库里带的快照 */
  source: 'github' | 'cache' | 'fallback'
}
