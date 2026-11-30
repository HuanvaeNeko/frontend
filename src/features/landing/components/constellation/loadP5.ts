/**
 * 整个仓库里唯一出现 p5 子路径 import 的地方。
 *
 * 为什么不用 `import('p5')`：默认入口 = core + 全部插件 + WebGL 渲染器 + 友好报错系统，
 * 打包后 ≈ 1,214 KB（gzip ≈ 351 KB）。2D 生成图只要 core + color / shape / math 三个插件，
 * 实测 ≈ 428 KB（gzip ≈ 129 KB），gzip 后只有默认入口的三分之一多一点。代价是子路径没有类型声明，见 p5Subpaths.d.ts。
 *
 * 这个模块只在「靠近视口 && 非受限设备」时才由 ConstellationCanvas 动态 import。
 */
export type P5Constructor = typeof import('p5').default

type PrototypeWithAccs = { _addAccsOutput?: unknown }

export async function loadP5(): Promise<P5Constructor> {
  const p5 = (await import('p5/core')).default
  ;(await import('p5/color')).default(p5)
  ;(await import('p5/shape')).default(p5)
  ;(await import('p5/math')).default(p5)

  // p5 2.4.0 的 fn.resizeCanvas() 调 this._addAccsOutput() 时漏了可选链，而这个方法只有
  // accessibility 插件才会挂到原型上：不装插件的话 resizeCanvas() / pixelDensity(n) 必抛
  // TypeError: this._addAccsOutput is not a function。补一个最小实现（返回 false =
  // 没有「无障碍输出」需要更新），比多打包一个用不上的插件划算；将来 p5 修了或装了插件就跳过。
  const proto = p5.prototype as PrototypeWithAccs
  if (typeof proto._addAccsOutput !== 'function') {
    proto._addAccsOutput = () => false
  }
  return p5
}
