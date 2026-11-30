import { useLoaderData } from 'react-router'
import { useI18n } from '@/i18n/I18nProvider'
import { ROUTES } from '@/lib/routes'
import DownloadBar from './DownloadBar'

/** 占位：新首页由 feat/landing-redesign 的落地页部分替换，这里只保证路由能跑、下载条有数据。 */
export default function LandingPage() {
  const { t } = useI18n()
  const { release } = useLoaderData<typeof import('@/app/routes/home').loader>()
  return (
    <main className="h-full w-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <h1 className="p-10 text-4xl font-bold">{t('landing.hero.title')}</h1>
      <DownloadBar release={release} />
      <p className="p-10">
        <a href={ROUTES.auth.login} className="text-sky-600">{t('landing.hero.openApp')}</a>
      </p>
    </main>
  )
}
