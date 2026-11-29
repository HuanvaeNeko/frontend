import type { MetaFunction } from 'react-router'
import { Outlet } from 'react-router'
import { UiRoot } from '@/features/hig/framework'
import { mergeMeta } from '@/lib/meta'

/** 预览版不进搜索引擎：它和现网是同一个站点，不该被当成重复内容收进去。 */
export const meta: MetaFunction = ({ matches }) => mergeMeta(matches, [{ name: 'robots', content: 'noindex, nofollow, noarchive' }])

export default function UiLayout() {
  return (
    <UiRoot>
      <Outlet />
    </UiRoot>
  )
}
