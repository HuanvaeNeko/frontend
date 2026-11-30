import AuthorizePage from '@/features/hig/oauth/AuthorizePage'

// 第三方授权页：自己管登录态（未登录先去登录页再回来），不套壳
export default function UiOauthAuthorizeRoute() {
  return <AuthorizePage />
}
