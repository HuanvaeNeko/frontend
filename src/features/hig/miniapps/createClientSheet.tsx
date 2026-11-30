import { Plus, X } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { OAUTH_SCOPES, oauthApi, scopeLabelKey, type CreateClientRequest, type CreateClientResponse } from '@/features/oauth/api/oauth'
import { isValidRedirectUri } from '@/features/oauth/lib/redirectUri'
import { useI18n } from '@/i18n/I18nProvider'
import { Button, Glyph, IconButton, Sheet, Text, TextField, Toggle } from '../design'

const NS = 'shell.oauth.clients'

interface UriRow {
  id: string
  value: string
}

const emptyRow = (): UriRow => ({ id: crypto.randomUUID(), value: '' })

/**
 * 新建 OAuth 客户端（HIG Sheet 表单）：应用名必填、至少一条合法回调地址；权限范围默认只勾「基本资料」。
 * 校验规则与旧版一致：回调地址走 isValidRedirectUri（http(s) 绝对地址或 / 开头的站内路径），
 * 空行直接忽略；提交失败把原因放在 role=alert 的段落里，Sheet 不关。
 */
export function CreateClientSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (response: CreateClientResponse) => void }) {
  const { t } = useI18n()
  const [appName, setAppName] = useState('')
  const [description, setDescription] = useState('')
  const [homepage, setHomepage] = useState('')
  const [uris, setUris] = useState<UriRow[]>(() => [emptyRow()])
  const [scopes, setScopes] = useState<string[]>(['profile'])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formId = useId()
  const errorId = useId()

  const filled = uris.map((row) => row.value.trim()).filter((value) => value !== '')
  const invalid = filled.some((value) => !isValidRedirectUri(value))
  const canSubmit = appName.trim() !== '' && filled.length > 0 && !invalid && !submitting

  const updateUri = (id: string, value: string) => setUris((rows) => rows.map((row) => (row.id === id ? { ...row, value } : row)))
  const removeUri = (id: string) => setUris((rows) => rows.filter((row) => row.id !== id))
  const toggleScope = (scope: string) => setScopes((current) => (current.includes(scope) ? current.filter((s) => s !== scope) : [...current, scope]))

  const reset = () => {
    setAppName('')
    setDescription('')
    setHomepage('')
    setUris([emptyRow()])
    setScopes(['profile'])
    setError(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    const request: CreateClientRequest = { app_name: appName.trim(), redirect_uris: filled }
    if (description.trim()) request.app_description = description.trim()
    if (homepage.trim()) request.app_homepage_url = homepage.trim()
    if (scopes.length > 0) request.scopes = OAUTH_SCOPES.filter((scope) => scopes.includes(scope))
    try {
      const response = await oauthApi.createClient(request)
      reset()
      onCreated(response)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t(`${NS}.createFailed`))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      size="wide"
      title={t(`${NS}.formTitle`)}
      footer={
        <>
          <Button variant="plain" onClick={onClose} disabled={submitting}>
            {t(`${NS}.cancel`)}
          </Button>
          <Button type="submit" form={formId} variant="prominent" disabled={!canSubmit} data-testid="oauth-client-submit">
            {submitting ? t(`${NS}.submitting`) : t(`${NS}.submit`)}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)} noValidate className="hig-oauth-form" aria-describedby={error ? errorId : undefined}>
        <Field label={t(`${NS}.appName`)}>
          <TextField value={appName} onChange={(event) => setAppName(event.target.value)} maxLength={100} placeholder={t(`${NS}.appNamePlaceholder`)} aria-label={t(`${NS}.appName`)} autoComplete="off" />
        </Field>
        <Field label={t(`${NS}.appDescription`)}>
          <TextField value={description} onChange={(event) => setDescription(event.target.value)} aria-label={t(`${NS}.appDescription`)} autoComplete="off" />
        </Field>
        <Field label={t(`${NS}.appHomepage`)}>
          <TextField value={homepage} onChange={(event) => setHomepage(event.target.value)} placeholder="https://example.com" aria-label={t(`${NS}.appHomepage`)} autoComplete="url" inputMode="url" />
        </Field>
        <div className="hig-oauth-field">
          <Text as="span" className="hig-oauth-label">
            {t(`${NS}.redirectUris`)}
          </Text>
          {uris.map((row) => {
            const value = row.value.trim()
            const rowInvalid = value !== '' && !isValidRedirectUri(value)
            return (
              <div key={row.id} className="hig-oauth-uri">
                <div className="hig-oauth-uri-row">
                  <TextField
                    value={row.value}
                    onChange={(event) => updateUri(row.id, event.target.value)}
                    placeholder="https://example.com/callback"
                    aria-label={t(`${NS}.redirectUri`)}
                    aria-invalid={rowInvalid ? 'true' : undefined}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {uris.length > 1 ? (
                    <IconButton label={t(`${NS}.removeRedirectUri`)} variant="plain" onClick={() => removeUri(row.id)}>
                      <Glyph icon={X} size={17} />
                    </IconButton>
                  ) : null}
                </div>
                {rowInvalid ? (
                  <Text className="hig-oauth-error">
                    {t(`${NS}.redirectUriInvalid`)}
                  </Text>
                ) : null}
              </div>
            )
          })}
          <div>
            <Button variant="gray" size="small" onClick={() => setUris((rows) => [...rows, emptyRow()])}>
              <Glyph icon={Plus} size={17} />
              {t(`${NS}.addRedirectUri`)}
            </Button>
          </div>
        </div>
        <div className="hig-oauth-field">
          <Text as="span" className="hig-oauth-label">
            {t(`${NS}.scopesLabel`)}
          </Text>
          {OAUTH_SCOPES.map((scope) => {
            const label = t(scopeLabelKey(scope))
            const descKey = `shell.oauth.scopeDesc.${scope}`
            const desc = t(descKey)
            return (
              <div key={scope} className="hig-oauth-toggle-row">
                <span className="hig-oauth-toggle-text">
                  <Text>{label}</Text>
                  {desc !== descKey ? (
                    <Text variant="footnote" tone="secondary">
                      {desc}
                    </Text>
                  ) : null}
                </span>
                <Toggle id={`oauth-client-scope-${scope}`} label={label} checked={scopes.includes(scope)} onChange={() => toggleScope(scope)} />
              </div>
            )
          })}
        </div>
        {error ? (
          <p role="alert" id={errorId} className="hig-oauth-error">
            {t(`${NS}.createFailed`)}: {error}
          </p>
        ) : null}
      </form>
    </Sheet>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="hig-oauth-field">
      <Text as="span" className="hig-oauth-label">
        {label}
      </Text>
      {children}
    </div>
  )
}
