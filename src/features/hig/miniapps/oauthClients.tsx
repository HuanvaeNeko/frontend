import { Copy, KeyRound, MoreHorizontal, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { oauthApi, scopeLabelKey, type OAuthClient } from '@/features/oauth/api/oauth'
import { useI18n } from '@/i18n/I18nProvider'
import { Avatar, Glyph, IconButton, Menu, Row, Section, Text, useConfirm, type MenuItem } from '../design'
import { UiEmptyPane, UiPaneLoading, useUiToast } from '../framework'
import { ListError } from './listError'
import { CreateClientSheet } from './createClientSheet'
import { SecretSheet, type SecretField } from './secretSheet'

const NS = 'shell.oauth.clients'

/** 整行当菜单锚点（行被 Menu 的锚点 span 包一层，要让它撑满宽度，分隔线由 miniapps.css 补回） */
const ROW_ANCHOR = { display: 'flex', width: '100%', minWidth: 0 } as const

interface SecretState {
  title: string
  fields: SecretField[]
}

/**
 * OAuth 客户端分段（HIG）：客户端列表 + 行尾菜单（复制 client_id；外部客户端另有重置密钥 / 删除）。
 * 危险操作走 useConfirm 两步确认，确认期间该行菜单项禁用；删除成功后本地移除，不整表重拉。
 * 新建成功后弹出的凭据 Sheet 由本组件持有（onCreated），入口按钮在页面标题栏。
 */
export function OAuthClientsTab({ creating, onCloseCreate }: { creating: boolean; onCloseCreate: () => void }) {
  const { t } = useI18n()
  const toast = useUiToast()
  const { confirm, dialog } = useConfirm()
  const [clients, setClients] = useState<OAuthClient[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opError, setOpError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [secret, setSecret] = useState<SecretState | null>(null)

  const load = useCallback(() => {
    setError(null)
    setClients(null)
    oauthApi.listClients()
      .then(setClients)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const showSecret = useCallback(
    (name: string, clientId: string, clientSecret: string) =>
      setSecret({
        title: t(`${NS}.secretTitle`, { name }),
        fields: [
          { label: t(`${NS}.clientId`), value: clientId },
          { label: t(`${NS}.clientSecret`), value: clientSecret },
        ],
      }),
    [t],
  )
  const closeSecret = useCallback(() => setSecret(null), [])

  const withBusy = async (client: OAuthClient, operation: () => Promise<void>) => {
    setBusyId(client.client_id)
    setOpError(null)
    try {
      await operation()
    } catch (err) {
      setOpError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyId(null)
    }
  }

  const resetSecret = async (client: OAuthClient) => {
    const ok = await confirm({
      title: t(`${NS}.resetSecret`),
      message: t(`${NS}.resetSecretDesc`),
      confirmLabel: t('shell.oauth.confirm'),
      cancelLabel: t(`${NS}.cancel`),
      destructive: true,
    })
    if (!ok) return
    await withBusy(client, async () => {
      const { client_secret } = await oauthApi.resetClientSecret(client.client_id)
      showSecret(client.app_name, client.client_id, client_secret)
    })
  }

  const removeClient = async (client: OAuthClient) => {
    const ok = await confirm({
      title: t(`${NS}.del`),
      message: t(`${NS}.deleteDesc`),
      confirmLabel: t(`${NS}.confirmDelete`),
      cancelLabel: t(`${NS}.cancel`),
      destructive: true,
    })
    if (!ok) return
    await withBusy(client, async () => {
      await oauthApi.deleteClient(client.client_id)
      setClients((current) => (current ? current.filter((item) => item.client_id !== client.client_id) : current))
      toast.success(t(`${NS}.deleted`))
    })
  }

  const copyClientId = async (client: OAuthClient) => {
    try {
      await navigator.clipboard.writeText(client.client_id)
      toast.success(t(`${NS}.copied`))
    } catch {
      toast.error(t(`${NS}.copyFailed`))
    }
  }

  const onMenuSelect = (client: OAuthClient) => (id: string) => {
    if (id === 'copy') void copyClientId(client)
    else if (id === 'reset') void resetSecret(client)
    else if (id === 'delete') void removeClient(client)
  }

  const onCreated = (response: { client_id: string; client_secret: string; app_name: string }) => {
    onCloseCreate()
    showSecret(response.app_name, response.client_id, response.client_secret)
    load()
  }

  let body: ReactNode
  if (error) {
    body = <ListError message={error} onRetry={load} />
  } else if (clients === null) {
    body = <UiPaneLoading label={t('shell.list.loading')} />
  } else if (clients.length === 0) {
    body = (
      <div className="hig-miniapps-state" data-testid="oauth-clients-empty">
        <UiEmptyPane title={t(`${NS}.empty`)}>{t(`${NS}.emptyHint`)}</UiEmptyPane>
      </div>
    )
  } else {
    body = (
      <div className="hig-pane-body hig-miniapps-list" data-testid="oauth-clients">
        <Section>
          {clients.map((client) => (
            <ClientRow key={client.client_id} client={client} busy={busyId === client.client_id} onSelect={onMenuSelect(client)} />
          ))}
        </Section>
      </div>
    )
  }

  return (
    <>
      {body}
      {opError ? (
        <div className="hig-miniapps-notice" role="alert">
          <Text variant="footnote" className="hig-oauth-error">
            {t(`${NS}.opFailed`)}: {opError}
          </Text>
        </div>
      ) : null}
      {creating ? <CreateClientSheet onClose={onCloseCreate} onCreated={onCreated} /> : null}
      <SecretSheet open={secret !== null} title={secret?.title ?? ''} fields={secret?.fields ?? []} onClose={closeSecret} />
      {dialog}
    </>
  )
}

/**
 * 一行客户端：头像 + 应用名；副标题按「类型 / 已停用 / 权限 / 回调地址 / Client ID」拆成独立的 span，
 * 便于读屏器按项朗读；行尾「更多」菜单里的危险项只给外部客户端。
 */
function ClientRow({ client, busy, onSelect }: { client: OAuthClient; busy: boolean; onSelect: (id: string) => void }) {
  const { t } = useI18n()
  const external = client.client_type === 'external'
  const separator = t('shell.oauth.listSeparator')
  const items: MenuItem[] = [
    { id: 'copy', label: t(`${NS}.copy`), icon: <Glyph icon={Copy} size={17} /> },
    ...(external
      ? [
          { id: 'reset', label: `${t(`${NS}.resetSecret`)}…`, icon: <Glyph icon={KeyRound} size={17} />, separatorBefore: true, disabled: busy },
          { id: 'delete', label: `${t(`${NS}.del`)}…`, icon: <Glyph icon={Trash2} size={17} />, destructive: true, disabled: busy },
        ]
      : []),
  ]
  return (
    <Menu items={items} onSelect={onSelect} align="end" anchorStyle={ROW_ANCHOR}>
      {({ open, toggle, triggerProps }) => (
        <Row
          data-testid={`oauth-client-${client.client_id}`}
          data-menu-open={open ? 'true' : undefined}
          chevron={false}
          leading={<Avatar name={client.app_name} src={client.app_logo_url} size={36} />}
          title={client.app_name}
          subtitle={
            <span className="hig-oauth-client-meta">
              <span>{external ? t(`${NS}.typeExternal`) : t(`${NS}.typeInternal`)}</span>
              {client.is_active ? null : <span>{t(`${NS}.inactive`)}</span>}
              <span>
                {t(`${NS}.scopes`)}: {client.allowed_scopes.map((scope) => t(scopeLabelKey(scope))).join(separator)}
              </span>
              <span>
                {t(`${NS}.redirectUris`)}: {client.redirect_uris.join(separator)}
              </span>
              <span className="hig-oauth-client-id">{client.client_id}</span>
            </span>
          }
          accessory={
            <IconButton label={t(`${NS}.menu`)} variant="plain" {...triggerProps} onClick={toggle} data-testid="oauth-client-menu">
              <Glyph icon={MoreHorizontal} />
            </IconButton>
          }
        />
      )}
    </Menu>
  )
}
