import type { MetaFunction } from 'react-router'
import LandingPage from '@/features/landing/components/LandingPage'
import { mergeMeta } from '@/lib/meta'
import { getLatestRelease } from '../../../server/releases'

const APP_URL = 'https://huanvae.cn'

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Huanvae Chat',
  url: `${APP_URL}/`,
}

const softwareJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Huanvae Chat',
  applicationCategory: 'CommunicationApplication',
  operatingSystem: 'Windows, macOS, Linux, Android, Web',
  url: `${APP_URL}/`,
  downloadUrl: `${APP_URL}/downloads`,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
}

export const meta: MetaFunction = ({ matches }) =>
  mergeMeta(matches, [
    { title: 'Huanvae Chat - AI聊天、群聊与视频会议' },
    { name: 'description', content: '聊天、开会、AI 助手，在一个窗口里。即时消息、群组、高清视频会议与 AI 助手，Windows、macOS、Linux、Android 和网页端同步。' },
    { property: 'og:url', content: APP_URL },
    { property: 'og:type', content: 'website' },
    { property: 'og:title', content: 'Huanvae Chat - 聊天、开会、AI 助手，在一个窗口里' },
    { property: 'og:description', content: '即时消息、群组、高清视频会议与 AI 助手，多端同步。' },
    { property: 'og:image', content: `${APP_URL}/og.png` },
    { property: 'og:image:type', content: 'image/png' },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: 'Huanvae Chat' },
    { name: 'twitter:card', content: 'summary_large_image' },
    { property: 'twitter:image', content: `${APP_URL}/og.png` },
    { 'script:ld+json': [websiteJsonLd, softwareJsonLd] },
  ])

/** 首页的 HTML 被 CF 边缘缓存 10 分钟，loader 只在回源那一刻跑，所以版本号最多晚 10 分钟，可以接受。 */
export const loader = async () => ({ release: await getLatestRelease() })
export const shouldRevalidate = () => false

export default function Home() {
  return <LandingPage />
}
