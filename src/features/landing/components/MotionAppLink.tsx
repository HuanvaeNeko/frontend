'use client'

import type { ReactNode } from 'react'
import { motion, useReducedMotion, type MotionProps } from 'motion/react'
import AppLink, { type AppLinkProps } from '@/components/common/AppLink'

/**
 * Motion 自带一套与 DOM 同名但形参不同的事件（onAnimationStart、onDragStart…），直接和 <a> 的
 * props 交叉会类型冲突。这里只透传链接本身的属性：凡 MotionProps 里有的 key（style、children
 * 除外）一律不透传。
 */
export type MotionLinkProps = Omit<AppLinkProps, keyof MotionProps | 'children' | 'style'> & {
  style?: MotionProps['style']
  children: ReactNode
}

// AppLink 是普通函数组件；React 19 里 ref 就是普通 prop，会随 {...rest} 原样传到 <Link>，
// 所以 Motion 能拿到真实 DOM 来写 transform，不需要改 AppLink。
export const MotionAppLink = motion.create(AppLink)

/** CSS 过渡只留给颜色 / 阴影 / hover 上浮；transform 归 Motion 管（见 docs/ANIMATION.md） */
export const LINK_TRANSITION =
  'transition-[color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,translate] duration-150 ease-out'

/**
 * 链接的「按下回弹」。落地页上凡是能点的胶囊按钮都走它：反馈跟手势走、松手弹回，
 * 减少动态效果时不做。
 */
export function TapLink({ children, ...props }: MotionLinkProps) {
  const reduceMotion = useReducedMotion()
  return (
    <MotionAppLink {...props} whileTap={reduceMotion ? undefined : { scale: 0.97 }}>
      {children}
    </MotionAppLink>
  )
}
