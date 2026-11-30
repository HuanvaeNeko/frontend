import { useI18n } from '@/i18n/I18nProvider'
import { UiEmptyPane } from '@/features/hig/framework'

/** 占位：这一页还没搬到 HIG，移植任务会整体替换。 */
export default function MiniappsPage() {
  const { t } = useI18n()
  return <UiEmptyPane title="MiniappsPage">{t('shell.list.loading')}</UiEmptyPane>
}
