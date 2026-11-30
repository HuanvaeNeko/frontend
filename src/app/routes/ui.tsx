import type { MetaFunction } from 'react-router'
import { Outlet } from 'react-router'
import { UiRoot } from '@/features/hig/framework'
import { mergeMeta } from '@/lib/meta'

/**
 * `/app/*` 现在就是正式应用，不再挂预览时代的 noindex；只把祖先的 meta（viewport、theme-color 等）拼回来。
 */
export const meta: MetaFunction = ({ matches }) => mergeMeta(matches, [])

export default function UiLayout() {
  return (
    <UiRoot>
      <Outlet />
    </UiRoot>
  )
}
