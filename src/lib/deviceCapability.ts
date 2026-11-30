/** Navigator 上三个还没进 lib.dom 的字段 */
export type DeviceNavigator = Navigator & {
  connection?: { saveData?: boolean }
  deviceMemory?: number
}

/**
 * 受限设备不加载重型的装饰画布（three.js 背景 chunk 538 KB、p5.js 生成图 1 MB+，加上持续的
 * GPU / CPU 渲染，对这些设备是纯负担）：
 * - 省流量模式（Save-Data）；
 * - `navigator.deviceMemory` 存在且小于 4 GB（Chrome / Android 上有，iOS / 桌面 Safari 没有 → 不拦）；
 * - 小屏触屏：粗指针（手机 / 平板）且视口宽度小于 1024。
 * 三个条件任一命中就视为受限；外壳照常渲染，只少一层装饰。
 *
 * three.js 全局背景和 p5.js 生成图共用这一份判断，免得两处各写一套、口径漂移。
 */
export function backdropBlockedByDevice(nav: DeviceNavigator = navigator, win: Window = window): boolean {
  if (nav.connection?.saveData === true) return true
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 4) return true
  if (win.matchMedia('(pointer: coarse)').matches && win.innerWidth < 1024) return true
  return false
}
