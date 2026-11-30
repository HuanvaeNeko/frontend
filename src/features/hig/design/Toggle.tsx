import { useState, type ComponentPropsWithoutRef } from 'react'

/**
 * 开关（HIG《Switches》）：51×31，开 = 系统绿。按住时把手会变宽一点，这是 iOS 的手感。
 */

export interface ToggleProps extends Omit<ComponentPropsWithoutRef<'button'>, 'onChange' | 'checked' | 'defaultChecked'> {
  checked?: boolean
  defaultChecked?: boolean
  onChange?: (checked: boolean) => void
  /** 必填的无障碍标签。 */
  label: string
}

export function Toggle({ checked, defaultChecked = false, onChange, label, className, type = 'button', ...rest }: ToggleProps) {
  const [internal, setInternal] = useState(defaultChecked)
  const isControlled = checked !== undefined
  const on = isControlled ? checked : internal
  const classes = ['hig-toggle', className ?? ''].filter(Boolean).join(' ')
  return (
    <button
      {...rest}
      type={type}
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={classes}
      data-on={on ? 'true' : 'false'}
      onClick={(event) => {
        rest.onClick?.(event)
        const next = !on
        if (!isControlled) setInternal(next)
        onChange?.(next)
      }}
    >
      <span className="hig-toggle-knob" />
    </button>
  )
}
