import { useCallback, useEffect, useMemo, useState } from 'react'
import { TriangleExclamationPoint } from 'lucide-react'
import { type AuthorizeRequest, oauthApi, scopeLabelKey } from '@/features/oauth/api/oauth'
import { appendQuery, browserNav } from '@/features/oauth/lib/redirect'
import { isValidRedirectUri } from '@/features/oauth/lib/redirectUri'
import { useI18n } from '@/i18n/I18nProvider'
import { useRouter, useSearchParams } from '@/lib/navigation'
import { Avatar, Button, Glyph, LiquidGlass, Row, Section, Text } from '../design'
import { UI_ROUTES, UiPaneLoading, UiProtected } from '../framework'
import './authorize.css'

const NS = 'shell.oauth.authorize'

/** query → 请求体；缺必填或 PKCE 只给一半 → null（错误页，不跳转） */
export function parseAuthorizeQuery(params: URLSearchParams): AuthorizeRequest | null {
  const client_id = params.get('client_id')
  const redirect_uri = params.get('redirect_uri')
  if (!client_id || !redirect_uri) return null
  const challenge = params.get('code_challenge')
  const method = params.get('code_challenge_method')
  if ((challenge === null) !== (method === null)) return null
  if (method !== null && method !== 'S256') return null
  const req: AuthorizeRequest = { client_id, redirect_uri, scope: params.get('scope') || 'profile' }
  const state = params.get('state')
  if (state !== null) req.state = state
  if (challenge !== null) {
    req.code_challenge = challenge
    req.code_challenge_method = 'S256'
  }
  return req
}

type Phase =
  | { kind: 'invalid' }
  | { kind: 'loading' }
  | { kind: 'consent'; appName: string; logo: string | null; scopes: string[]; submitting: boolean }
  | { kind: 'redirecting' }
  | { kind: 'denied'; redirected: boolean }
  | { kind: 'error'; message: string }

/**
 * 托管授权页（spec §6.4）的 HIG 版：全屏一扇玻璃卡片、不进壳。登录守卫由 UiProtected 提供
 * （未登录时 ProtectedRoute 带 `next` 跳登录页，与旧版一样）；会话确认期间显示同一张卡片的
 * 「正在核对应用信息…」占位，而不是壳的骨架。跳转目标只用后端回传的 redirect_uri（后端已按
 * 注册白名单校验）；拒绝分支没有后端回传，才用 query 的 redirect_uri，且必须过 isValidRedirectUri。
 */
export default function AuthorizePage() {
  return (
    <UiProtected fallback={<AuthorizeFallback />}>
      <AuthorizeScreen />
    </UiProtected>
  )
}

function AuthorizeFallback() {
  const { t } = useI18n()
  return (
    <div className="hig-authorize-screen" data-testid="authorize-page">
      <UiPaneLoading label={t(`${NS}.loading`)} />
    </div>
  )
}

function AuthorizeScreen() {
  const { t } = useI18n()
  const router = useRouter()
  const searchParams = useSearchParams()
  const req = useMemo(() => parseAuthorizeQuery(new URLSearchParams(searchParams.toString())), [searchParams])
  const [phase, setPhase] = useState<Phase>(req ? { kind: 'loading' } : { kind: 'invalid' })

  // useCallback：两者都在下面的 useEffect 里被引用，必须是稳定引用才能诚实地把它们
  // 列进依赖数组——否则要么漏列（exhaustive-deps 警告，本仓禁止使用 lint 抑制注释压掉），
  // 要么列了但每次渲染 effect 都重新触发（这两个函数字面量本来每次渲染都是新的）。
  const finish = useCallback((code: string, state: string | null, redirectUri: string) => {
    setPhase({ kind: 'redirecting' })
    browserNav.assign(appendQuery(redirectUri, { code, state }))
  }, [])
  const fail = useCallback((e: unknown) => setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) }), [])

  useEffect(() => {
    if (!req) return
    let alive = true
    oauthApi.authorize(req).then((res) => {
      if (!alive) return
      if (res.kind === 'code') finish(res.code, res.state, res.redirect_uri)
      else setPhase({ kind: 'consent', appName: res.app_name, logo: res.app_logo_url, scopes: res.scopes, submitting: false })
    }).catch((e: unknown) => { if (alive) fail(e) })
    return () => { alive = false }
    // req 由 query 派生，query 变了整页都会重新走一遍
  }, [req, finish, fail])

  const allow = async () => {
    if (!req || phase.kind !== 'consent') return
    setPhase({ ...phase, submitting: true })
    try {
      const res = await oauthApi.authorize({ ...req, consent: true })
      if (res.kind === 'code') finish(res.code, res.state, res.redirect_uri)
      else setPhase({ kind: 'consent', appName: res.app_name, logo: res.app_logo_url, scopes: res.scopes, submitting: false })
    } catch (e: unknown) {
      fail(e)
    }
  }
  const deny = () => {
    if (!req) return
    // 拒绝分支是全流程里唯一没有服务端背书的跳转：kind:'code' 用的是后端回传的
    // redirect_uri（后端已按注册白名单验过），这里用的却是 query 里的原始值——从头到尾
    // 没有任何一次服务端确认过它。它敢跳，依据是后端在返回 consent_required 之前已经把
    // 这个 redirect_uri 对该 client_id 的注册白名单校验过了（RFC 6749 §4.1.2.1 要求
    // 如此，Task 4 也见过「redirect_uri 未注册」的 400 契约）——下面这两层本地检查只是
    // 第二道防线，不是主防线。如果将来确认后端在 consent 阶段不做这层校验，这里不足以
    // 兜底：任何人都能拿一个已注册的 client_id 配任意站外 redirect_uri 走到同意页，
    // 再靠「拒绝」把用户送走。届时正确的修法是把这个分支改成「不跳转、只显示已拒绝」，
    // 不是继续在 isValidRedirectUri 里加字符黑名单（controller 已裁决：绝对 http(s)
    // 一律放行是刻意的既有政策，见 redirectUri.ts 的函数注释，这里不能顺手收紧）。
    //
    // 纵深防御：不该只信 isValidRedirectUri 一次布尔判断就跳，这里跳转前用独立于它内部
    // 实现的解析结果再核验一遍：原串以 `/` 开头、意图是站内路径的，解析后必须真的同源；
    // 否则（意图是绝对地址）只能再确认协议是 http(s)。isValidRedirectUri 内部的
    // hasControlChars 与 origin 比对对控制字符走私这一族是互相冗余的（两层单独留一层都
    // 挡得住），真正独立兜底、不能删的是这里——两层都失守时只有这段二次核验能拦住实际跳转
    // （变异校验记录见 2026-09-11-settings-completion/task-6-report.md「修复第 1 轮」）。
    if (isValidRedirectUri(req.redirect_uri)) {
      const resolved = new URL(req.redirect_uri, location.origin)
      const expectSameOrigin = req.redirect_uri.trim().startsWith('/')
      const safe = expectSameOrigin
        ? resolved.origin === location.origin
        : resolved.protocol === 'http:' || resolved.protocol === 'https:'
      if (safe) {
        setPhase({ kind: 'denied', redirected: true })
        browserNav.assign(appendQuery(req.redirect_uri, { error: 'access_denied', state: req.state ?? null }))
        return
      }
    }
    setPhase({ kind: 'denied', redirected: false })
  }

  return (
    <div className="hig-authorize-screen" data-testid="authorize-page">
      <LiquidGlass className="hig-authorize-card" radius={28}>
        <Text as="div" variant="footnote" tone="secondary" className="hig-authorize-caption">
          {t(`${NS}.title`)}
        </Text>
        {phase.kind === 'invalid' ? (
          <>
            <p role="alert" className="hig-authorize-error" data-testid="authorize-error">
              {t(`${NS}.invalid`)}
            </p>
            <Text as="p" variant="footnote" tone="secondary" className="hig-authorize-status">
              {t(`${NS}.invalidHint`)}
            </Text>
          </>
        ) : null}
        {phase.kind === 'loading' ? (
          <Text as="p" variant="callout" tone="secondary" className="hig-authorize-status">
            {t(`${NS}.loading`)}
          </Text>
        ) : null}
        {phase.kind === 'redirecting' ? (
          <Text as="p" variant="callout" className="hig-authorize-status">
            {t(`${NS}.redirecting`)}
          </Text>
        ) : null}
        {phase.kind === 'denied' ? (
          <>
            <Text as="p" variant="callout" className="hig-authorize-status">
              {t(`${NS}.denied`)}
            </Text>
            {!phase.redirected ? (
              <Text as="p" variant="footnote" tone="secondary" className="hig-authorize-status">
                {t(`${NS}.deniedNoRedirect`)}
              </Text>
            ) : null}
          </>
        ) : null}
        {phase.kind === 'error' ? (
          <>
            <p role="alert" className="hig-authorize-error" data-testid="authorize-error">
              <Glyph icon={TriangleExclamationPoint} size={17} />
              {t(`${NS}.failed`)}: {phase.message}
            </p>
            <div className="hig-authorize-footer">
              <Button variant="plain" onClick={() => router.push(UI_ROUTES.chat)}>
                {t(`${NS}.backToChat`)}
              </Button>
            </div>
          </>
        ) : null}
        {phase.kind === 'consent' ? (
          <>
            <div className="hig-authorize-app">
              <Avatar name={phase.appName} src={phase.logo} size={64} />
              <Text as="h1" variant="title1">
                {phase.appName}
              </Text>
              <Text as="p" variant="callout" tone="secondary">
                {t(`${NS}.accessRequest`, { name: phase.appName })}
              </Text>
            </div>
            <Section>
              {phase.scopes.map((s) => {
                const descKey = `shell.oauth.scopeDesc.${s}`
                const desc = t(descKey)
                return (
                  <Row key={s} data-testid={`authorize-scope-${s}`} chevron={false} title={t(scopeLabelKey(s))} subtitle={desc === descKey ? undefined : desc} />
                )
              })}
            </Section>
            <div className="hig-authorize-actions">
              <Button variant="gray" size="large" disabled={phase.submitting} onClick={deny} data-testid="authorize-deny">
                {t(`${NS}.deny`)}
              </Button>
              <Button variant="prominent" size="large" disabled={phase.submitting} onClick={() => void allow()} data-testid="authorize-allow">
                {t(`${NS}.allow`)}
              </Button>
            </div>
          </>
        ) : null}
      </LiquidGlass>
    </div>
  )
}
