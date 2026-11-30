import { Text } from '@/features/hig/design'
import { useEffect, useState } from 'react'

interface QrCodeProps {
  /** 要编码的地址：推荐 APK 套过当前镜像之后的完整 URL */
  url: string
  title: string
  hint: string
  alt: string
}

const SIZE = 240

/**
 * 安卓包下载二维码。`qrcode` 只在安卓标签页可见时（这个组件被挂载时）才动态加载，
 * 首屏 SSR 不背这个包；镜像切换后 URL 变了就重新生成，生成期间先占位，不出旧码。
 */
export function QrCode({ url, title, hint, alt }: QrCodeProps) {
  const [state, setState] = useState<{ url: string; src: string | null }>({ url, src: null })

  useEffect(() => {
    let cancelled = false
    setState({ url, src: null })
    import('qrcode')
      .then(({ toDataURL }) =>
        toDataURL(url, { margin: 1, width: SIZE, color: { dark: '#000', light: '#fff' } }),
      )
      .then((src) => {
        if (!cancelled) setState({ url, src })
      })
      .catch(() => {
        // 二维码只是辅助入口，生成失败就留空占位，页面上其它下载方式照常可用
      })
    return () => {
      cancelled = true
    }
  }, [url])

  const src = state.url === url ? state.src : null

  return (
    <aside className="dl-card dl-qr" aria-labelledby="dl-qr-title">
      <Text as="div" variant="headline" className="dl-qr-title" id="dl-qr-title">
        {title}
      </Text>
      <div className="dl-qr-image">
        {src ? (
          <img src={src} alt={alt} width={SIZE} height={SIZE} decoding="async" />
        ) : (
          <div className="dl-qr-placeholder" aria-hidden="true" />
        )}
      </div>
      <Text as="p" variant="footnote" tone="secondary" className="dl-qr-hint">
        {hint}
      </Text>
    </aside>
  )
}
