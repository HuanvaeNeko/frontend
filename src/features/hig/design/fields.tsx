import { Search, X } from 'lucide-react'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { iconProps } from './icons'

/**
 * 输入框（HIG《Text fields》）：圆角、填充底、聚焦时一圈 tint 光晕。
 * 搜索框（HIG《Search fields》）：胶囊形，放大镜在左，清除按钮在有内容时才出现。
 */

export interface TextFieldProps extends ComponentPropsWithRef<'input'> {
  /** 多行：渲染成 textarea。 */
  multiline?: boolean
}

export function TextField({ multiline = false, className, ...rest }: TextFieldProps) {
  const classes = ['hig-field', className ?? ''].filter(Boolean).join(' ')
  if (multiline) return <textarea className={classes} {...(rest as ComponentPropsWithRef<'textarea'>)} />
  return <input className={classes} {...rest} />
}

export interface SearchFieldProps extends Omit<ComponentPropsWithRef<'input'>, 'onChange' | 'value' | 'defaultValue'> {
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  /** 右侧清除按钮的标签，默认「清除」。 */
  clearLabel?: string
  leading?: ReactNode
}

export function SearchField({ value, defaultValue, onChange, clearLabel = '清除', className, leading, ...rest }: SearchFieldProps) {
  const controlled = value !== undefined
  const current = controlled ? value : undefined
  return (
    <div className={['hig-search', className ?? ''].filter(Boolean).join(' ')}>
      <span className="hig-search-icon">{leading ?? <Search {...iconProps(17)} />}</span>
      <input
        type="search"
        className="hig-field hig-search-input"
        value={current}
        defaultValue={defaultValue}
        onChange={(event) => onChange?.(event.target.value)}
        {...rest}
      />
      {current ? (
        <button type="button" className="hig-search-clear" aria-label={clearLabel} onClick={() => onChange?.('')}>
          <X size={12} strokeWidth={3} aria-hidden="true" focusable="false" />
        </button>
      ) : null}
    </div>
  )
}
