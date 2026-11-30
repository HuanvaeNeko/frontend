import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'

/**
 * 在内存路由下渲染预览版组件，起始地址由 path 指定。
 * 返回 router 以便断言 `router.state.location`（push / replace 的结果）。
 * 与 Fluent 版的 testUtils 一致，只是不再套 FluentProvider（HIG 组件直接吃 .hig 作用域的 CSS 类）。
 */
export function renderAt(path: string, element: ReactElement) {
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

/** 当前地址（pathname + search），用来断言路由改写 */
export function locationOf(router: ReturnType<typeof createMemoryRouter>): string {
  const { pathname, search } = router.state.location
  return `${pathname}${search}`
}
