import type { CSSProperties, ElementType, ReactNode } from 'react'

/**
 * 文字样式对应 Apple 的文字样式（Dynamic Type）：
 * 大标题 / 标题 1-3 / 标题行 / 正文 / 说明文 / 副标题 / 脚注 / 说明。
 * 尺寸全部来自 hig.css 的 --fs-* / --lh-*，手机媒体查询会整体切到 iOS 的档位。
 * 标题类默认就是 Apple 的字重（大标题 bold，title / headline semibold），不用再手动加。
 */

export type TextVariant =
  | 'largetitle'
  | 'title1'
  | 'title2'
  | 'title3'
  | 'headline'
  | 'body'
  | 'callout'
  | 'subheadline'
  | 'footnote'
  | 'caption'

export type TextTone = 'default' | 'secondary' | 'tertiary' | 'tint'

export interface TextProps {
  variant?: TextVariant
  tone?: TextTone
  /** 默认 span；要块级就传 'p' / 'div' / 'h1'。 */
  as?: ElementType
  className?: string
  style?: CSSProperties
  children?: ReactNode
  id?: string
}

function defaultWeight(variant: TextVariant): number | undefined {
  if (variant === 'largetitle') return 700
  if (variant === 'title1' || variant === 'title2' || variant === 'title3' || variant === 'headline') return 600
  return undefined
}

export function Text({ variant = 'body', tone = 'default', as: Tag = 'span', className, style, children, id }: TextProps) {
  const classes = [`hig-${variant}`, tone !== 'default' ? `hig-${tone}` : '', className ?? ''].filter(Boolean).join(' ')
  const TagEl = Tag as ElementType
  const weight = defaultWeight(variant)
  return (
    <TagEl className={classes} id={id} style={weight ? { fontWeight: weight, ...style } : style}>
      {children}
    </TagEl>
  )
}
