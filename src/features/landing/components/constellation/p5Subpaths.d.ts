/**
 * p5 2.4.0 的子路径入口（`p5/core`、`p5/color` …）在 package.json 里有 exports，但没有配套
 * 的类型声明。运行时它们分别导出「p5 类」和「把插件挂到类上的函数」，这里按实际形状补上声明，
 * 类型本身仍然复用官方 `p5` 包的 `types/p5.d.ts`（它把所有插件的方法都合并进了 p5 类）。
 */
type P5Class = typeof import('p5').default
type P5Addon = (p5: P5Class) => void

declare module 'p5/core' {
  const p5: P5Class
  export default p5
}

declare module 'p5/color' {
  const addon: P5Addon
  export default addon
}

declare module 'p5/shape' {
  const addon: P5Addon
  export default addon
}

declare module 'p5/math' {
  const addon: P5Addon
  export default addon
}
