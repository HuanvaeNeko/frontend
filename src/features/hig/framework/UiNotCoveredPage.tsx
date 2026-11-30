import { useI18n } from '@/i18n/I18nProvider'
import { useRouter } from '@/lib/navigation'
import { ROUTES } from '@/lib/routes'
import { Button, Text } from '../design'

const TEXT = {
  'zh-CN': { title: '预览版还没做到这一页', action: '去旧版界面看这一页' },
  'en-US': { title: 'The preview does not cover this page yet', action: 'Open it in the classic UI' },
} as const

/**
 * `/ui/*` 里还没被预览版覆盖的路径。把 `/ui/xxx` 映射回 `/app/xxx` 给一个去处，
 * 而不是留一个白屏——预览时点到还没做的功能不至于迷路。
 */
export function UiNotCoveredPage({ path }: { path: string }) {
  const { locale } = useI18n()
  const router = useRouter()
  const text = TEXT[locale] ?? TEXT['zh-CN']
  const classicPath = path === '' ? ROUTES.app.chat : `${ROUTES.webAppRoot}/${path.replace(/^\//, '')}`
  return (
    <div className="hig-pane-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 10 }}>
      <Text as="h2" variant="title2">
        {text.title}
      </Text>
      <Text variant="callout" tone="secondary">
        <code>{`/ui/${path}`}</code>
      </Text>
      <Button variant="prominent" style={{ marginTop: 12 }} onClick={() => router.push(classicPath)}>
        {text.action}
      </Button>
    </div>
  )
}
