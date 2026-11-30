'use client'

import { useLoaderData } from 'react-router'
import DownloadBar from './DownloadBar'
import { RELEASES_URL } from '@/lib/releases/endpoints'
import DetailsSection from './DetailsSection'
import HeroSection from './HeroSection'
import { LandingRoot } from './LandingRoot'
import LandingFooter from './LandingFooter'
import LandingNav from './LandingNav'
import MomentsSection from './MomentsSection'

/**
 * 落地页：导航 → 首屏 → 功能（滚动叙事）→ 还有这些 → 下载条 → 页脚。
 * release 由路由 loader 给（home.tsx），这里只是把它分发给需要版本的几块；拿不到就用 releases 列表页兜底。
 */
export default function LandingPage() {
  const { release } = useLoaderData<typeof import('@/app/routes/home').loader>()
  const changelogHref = release?.htmlUrl || RELEASES_URL

  return (
    <LandingRoot>
      <LandingNav changelogHref={changelogHref} />
      <HeroSection release={release} changelogHref={changelogHref} />
      <MomentsSection />
      <DetailsSection />
      {/* 导航里的「下载」指向这里：锚点落在下载条上，页脚在它下面 */}
      <div id="download" className="landing-download">
        <DownloadBar release={release} />
      </div>
      <LandingFooter changelogHref={changelogHref} />
    </LandingRoot>
  )
}
