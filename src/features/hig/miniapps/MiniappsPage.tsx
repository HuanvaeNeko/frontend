import { Plus } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { miniappsApi, resolveSameOriginUrl, type MiniAppSummary } from '@/features/miniapps/api/miniapps'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter, useSearchParams } from '@/lib/navigation'
import { Avatar, Button, Glyph, IconButton, Row, Section, SegmentedControl, Text, Toolbar, ToolbarFlex } from '../design'
import { UI_ROUTES, UiEmptyPane, UiPaneLoading } from '../framework'
import { ListError } from './listError'
import { OAuthClientsTab } from './oauthClients'
import './miniapps.css'

type ToolsTab = 'miniapps' | 'oauth'

function tabFrom(params: URLSearchParams): ToolsTab {
  return params.get('tab') === 'oauth' ? 'oauth' : 'miniapps'
}

function miniappsUrl(params: URLSearchParams): string {
  const query = params.toString()
  return query ? `${UI_ROUTES.miniapps}?${query}` : UI_ROUTES.miniapps
}

/**
 * 小程序 + OAuth 客户端（HIG 分组列表）：标题栏 + 「我的小程序 / OAuth 客户端」分段控件，下面是当前分段的 inset 列表。
 * `?tab=` 决定分段（默认小程序不带参数），与联系人页一致；OAuth 客户端分段下标题栏多一个「新建客户端」。
 */
export default function MiniappsPage() {
  const { t } = useI18n()
  const router = useRouter()
  const params = useSearchParams()
  const tab = tabFrom(params)
  // 新建客户端的 Sheet 由页面持有打开状态：入口按钮在标题栏，Sheet 本身在 OAuth 分段里
  const [creating, setCreating] = useState(false)

  // 只改写 tab，不动其它参数；replace 让返回键跳过中间态
  const setTab = useCallback(
    (value: ToolsTab) => {
      const next = new URLSearchParams(params)
      if (value === 'miniapps') next.delete('tab')
      else next.set('tab', value)
      void router.replace(miniappsUrl(next))
    },
    [params, router],
  )
  const closeCreate = useCallback(() => setCreating(false), [])

  return (
    <div className="hig-miniapps" data-testid="miniapps-page">
      <div className="hig-miniapps-inner">
        <header className="hig-miniapps-header">
          <Toolbar className="hig-miniapps-titlebar">
            <Text as="h1" variant="title1">
              {t('shell.nav.miniapps')}
            </Text>
            <ToolbarFlex />
            {tab === 'oauth' ? (
              <IconButton label={t('shell.oauth.clients.create')} variant="plain" onClick={() => setCreating(true)} data-testid="oauth-client-create">
                <Glyph icon={Plus} />
              </IconButton>
            ) : null}
          </Toolbar>
          <SegmentedControl<ToolsTab>
            className="hig-miniapps-segments"
            label={t('shell.oauth.segmentsLabel')}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'miniapps', label: t('shell.modals.miniappsTab') },
              { value: 'oauth', label: t('shell.modals.oauthClientsTab') },
            ]}
          />
        </header>
        <section className="hig-miniapps-tab">
          {tab === 'miniapps' ? <MiniappsTab /> : <OAuthClientsTab creating={creating} onCloseCreate={closeCreate} />}
        </section>
      </div>
    </div>
  )
}

function MiniappsTab() {
  const { t } = useI18n()
  const [apps, setApps] = useState<MiniAppSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(null)
    setApps(null)
    miniappsApi.listMy()
      .then(setApps)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  let body: ReactNode
  if (error) {
    body = <ListError message={error} onRetry={load} />
  } else if (apps === null) {
    body = <UiPaneLoading label={t('shell.list.loading')} />
  } else if (apps.length === 0) {
    body = (
      <div className="hig-miniapps-state" data-testid="miniapps-empty">
        <UiEmptyPane title={t('shell.modals.miniappsEmpty')} />
      </div>
    )
  } else {
    body = (
      <div className="hig-pane-body hig-miniapps-list">
        <Section>
          {apps.map((app) => (
            <MiniappRow key={app.miniapp_id} app={app} />
          ))}
        </Section>
      </div>
    )
  }
  return body
}

/**
 * 一行小程序：图标 + 显示名 + 描述；行尾「打开」只在 access_url 是同源 http(s) 地址时才出现，
 * 并以 noopener 打开——小程序地址来自服务端，这一道同源校验是最后一道闸，不能去掉。
 * （列表在 effect 里拉取，所以 resolveSameOriginUrl 只会在浏览器里执行。）
 */
function MiniappRow({ app }: { app: MiniAppSummary }) {
  const { t } = useI18n()
  const href = resolveSameOriginUrl(app.access_url)
  return (
    <Row
      data-testid={`miniapp-row-${app.miniapp_id}`}
      chevron={false}
      leading={<Avatar name={app.display_name} src={app.icon_url} size={36} />}
      title={app.display_name}
      subtitle={app.description || undefined}
      accessory={
        href ? (
          <Button variant="gray" size="small" onClick={() => window.open(href, '_blank', 'noopener')} data-testid={`miniapp-open-${app.miniapp_id}`}>
            {t('shell.modals.open')}
          </Button>
        ) : null
      }
    />
  )
}
