import { useI18n } from '@/i18n/I18nProvider'
import { Button, Row, Section } from '../design'

/** 列表加载失败：列表位置上的一张卡（标题 + 原因 + 重试），role=alert 让读屏器立刻播报。 */
export function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div className="hig-miniapps-notice" role="alert">
      <Section>
        <Row
          title={t('shell.list.loadFailed')}
          subtitle={message}
          chevron={false}
          accessory={
            <Button variant="gray" size="small" onClick={onRetry}>
              {t('shell.list.retry')}
            </Button>
          }
        />
      </Section>
    </div>
  )
}
