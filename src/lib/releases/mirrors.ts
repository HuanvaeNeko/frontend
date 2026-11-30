/**
 * 国内访问 GitHub Releases 经常断流，所以中文用户默认走加速镜像。镜像站换域名是家常便饭
 * （ghproxy.com 2026-11 已经302到别家首页），坏的时候只改这里，不用动组件。
 */
export interface Mirror {
  id: 'direct' | 'accelerated'
  /** 拼在 GitHub 资产地址前面；直连就是空串 */
  prefix: string
  /** 给人看的域名，下载页的「下载源」开关里显示 */
  host: string
}

export const MIRRORS: Mirror[] = [
  { id: 'direct', prefix: '', host: 'github.com' },
  { id: 'accelerated', prefix: 'https://ghfast.top/', host: 'ghfast.top' },
]

export const DEFAULT_MIRROR: Mirror['id'] = 'accelerated'
export const MIRROR_STORAGE_KEY = 'huanvae.download-mirror'

export function mirrorById(id: string | null | undefined): Mirror {
  return MIRRORS.find((m) => m.id === id) ?? MIRRORS.find((m) => m.id === DEFAULT_MIRROR) ?? MIRRORS[0]
}

export function withMirror(url: string, mirror: Mirror): string {
  return `${mirror.prefix}${url}`
}

/** 没有存过偏好时：中文用加速，其他语言直连 */
export function defaultMirrorForLocale(locale: string): Mirror {
  return mirrorById(locale.toLowerCase().startsWith('zh') ? 'accelerated' : 'direct')
}
