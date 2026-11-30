import { createContext, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * 弹层挂载点。所有菜单、表单、toast 都 portal 到这里，而不是 document.body：
 * 设计令牌都挂在 .hig 根节点上（data-theme 切深浅色），挂到 body 下面会丢变量。
 * UiRoot 里放 <HigPortalProvider>，它会往根里塞一个容器。
 */

const HigPortalContext = createContext<HTMLElement | null>(null)

export function HigPortalProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  return (
    <HigPortalContext.Provider value={node}>
      {children}
      <div ref={setNode} data-hig-portal="true" style={{ display: 'contents' }} />
    </HigPortalContext.Provider>
  )
}

export function HigPortal({ children }: { children: ReactNode }) {
  const node = useContext(HigPortalContext)
  const target = node ?? (typeof document !== 'undefined' ? document.body : null)
  if (!target) return null
  return createPortal(children, target)
}
