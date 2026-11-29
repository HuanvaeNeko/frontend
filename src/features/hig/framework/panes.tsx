import type { ReactNode } from 'react'
import { Button, Text } from '../design'

/** 右栏还没选中任何东西时的空状态：居中标题 + 一句说明 + 可选的引导动作。 */
export function UiEmptyPane({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="hig-pane-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 8 }}>
      <Text as="h2" variant="title2">
        {title}
      </Text>
      {children ? (
        <Text as="p" variant="callout" tone="secondary" style={{ maxWidth: 420 }}>
          {children}
        </Text>
      ) : null}
      {action ? <div style={{ marginTop: 12 }}>{action}</div> : null}
    </div>
  )
}

/** 空状态里的引导动作用：大号、着色玻璃（整个界面只该有一个）。 */
export function UiActionButton({ children, ...rest }: { children: ReactNode } & Omit<React.ComponentPropsWithoutRef<'button'>, 'children'>) {
  return (
    <Button variant="prominentGlass" size="large" {...rest}>
      {children}
    </Button>
  )
}

/** iOS 风格的活动指示器：一圈细线转着画。 */
export function UiSpinner({ size = 20 }: { size?: number }) {
  return (
    <span
      role="status"
      aria-label="加载中"
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        border: '2px solid color-mix(in srgb, var(--tint) 25%, transparent)',
        borderTopColor: 'var(--tint)',
        animation: 'hig-spin 0.8s linear infinite',
      }}
    />
  )
}

/** 列表栏 / 内容栏的加载态：居中一个指示器 + 可选文字。 */
export function UiPaneLoading({ label }: { label?: string }) {
  return (
    <div className="hig-pane-body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
      <UiSpinner />
      {label ? (
        <Text variant="subheadline" tone="secondary">
          {label}
        </Text>
      ) : null}
    </div>
  )
}
