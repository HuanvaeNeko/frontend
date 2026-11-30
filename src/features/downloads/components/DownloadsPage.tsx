import { useLoaderData } from 'react-router'
import { useI18n } from '@/i18n/I18nProvider'

/** 占位：新下载页由 feat/landing-redesign 的下载页部分替换，这里只保证 loader 数据通了。 */
export default function DownloadsPage() {
  const { t } = useI18n()
  const { release, platform } = useLoaderData<typeof import('@/app/routes/downloads').loader>()
  return (
    <main className="h-full w-full overflow-y-auto bg-slate-50 p-10 dark:bg-slate-950">
      <h1 className="text-3xl font-bold">{t('downloads.title')}</h1>
      <p className="mt-4 text-slate-600 dark:text-slate-300">
        {release.tag} · {release.source} · {platform}
      </p>
    </main>
  )
}
