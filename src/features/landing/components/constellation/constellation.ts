/**
 * 「对话星座」的纯模型：不碰 p5、不碰 DOM、同一个 seed 永远得到同一个结果，方便单测。
 *
 * 语义：progress = 0 时是散落在整块面板上游荡的噪点；progress = 1 时节点归位成 3–4 个簇，
 * 簇内有链路，链路上有消息脉冲在跑。中间态由 layoutAt 做「漫游位置 → 目标位置」的插值，
 * 每个节点有自己的 delay，于是汇聚有先后、不呆板。
 *
 * 面板中央是 h2 / 段落 / 按钮所在，必须留白（calm zone）：簇只放在左右三分之一 × 上下边带
 * （手机竖屏是顶部一带 + 左右贴边两列），落进中央区的候选点一律重采样，所以中央永远比四周空。
 *
 * 性能约定：layoutAt / linksAt / pulsesAt 都写进 model 上预分配的 Float32Array，逐帧路径零分配。
 */

/** 外部（GSAP ScrollTrigger）从 0 写到 1 的驱动对象；每帧只读，不能触发 React 渲染 */
export type ConstellationDrive = { progress: number }

/** 指针在画布坐标系（CSS px）里的位置；strength 0..1 让进入 / 离开可以平滑过渡 */
export interface ConstellationPointer {
  x: number
  y: number
  strength?: number
}

export interface ConstellationOptions {
  width: number
  height: number
  seed?: number
  /** 默认：竖屏面板 36、窄面板 40、宽面板 46 */
  nodeCount?: number
}

export interface ConstellationCluster {
  index: number
  /** 椭圆簇心 */
  x: number
  y: number
  rx: number
  ry: number
}

export interface ConstellationNode {
  index: number
  cluster: number
  /** progress = 0 时的漫游起点 */
  scatter: Readonly<{ x: number; y: number }>
  /** progress = 1 时的座位 */
  target: Readonly<{ x: number; y: number }>
  /** 核心半径（px） */
  radius: number
  /** 漫游幅度（px），随 progress 淡出 */
  driftRadius: number
  /** 漫游速度（noise 空间 / 秒） */
  driftSpeed: number
  /** 漫游相位偏移 */
  phase: number
  /** 0..0.28：progress 超过它才开始归位 */
  delay: number
  /** 0.55..1：越大越亮，每簇挑一两个当「枢纽」 */
  weight: number
}

export interface ConstellationLink {
  /** 节点下标，a < b */
  a: number
  b: number
  cluster: number
  /** 0.5..1：越短的链路越结实 */
  strength: number
  /** 0.3..0.85：progress 到这个值链路才开始出现 */
  reveal: number
  /** 两端归位后的长度，用来在拉伸时减淡 */
  targetLength: number
}

export interface ConstellationPulse {
  link: number
  /** 周期性调度：start 相位、duration 单程时长、period 周期（都是 ms） */
  start: number
  duration: number
  period: number
  /** true：从 b 向 a 跑 */
  reverse: boolean
}

export interface ConstellationModel {
  readonly width: number
  readonly height: number
  readonly seed: number
  /** 中央留白区（px） */
  readonly calm: Readonly<{ x0: number; y0: number; x1: number; y1: number }>
  readonly clusters: readonly ConstellationCluster[]
  readonly nodes: readonly ConstellationNode[]
  readonly links: readonly ConstellationLink[]
  readonly pulses: readonly ConstellationPulse[]
  /** 复用缓冲：layoutAt 的输出，[x0, y0, x1, y1, ...] */
  readonly positions: Float32Array
  /** 复用缓冲：layoutAt 顺带写入的每个节点归位程度 0..1（给渲染层调亮度 / 大小用） */
  readonly settled: Float32Array
  /** 复用缓冲：linksAt 的输出，每条链路当前 alpha */
  readonly linkAlpha: Float32Array
  /** 复用缓冲：linksAt 的输出，每条链路当前长度 */
  readonly linkLength: Float32Array
  /** 复用缓冲：pulsesAt 的输出，每条 PULSE_STRIDE 个数 */
  readonly pulseData: Float32Array
}

/** 中央留白区占面板的比例：中间 60% 宽 × 60% 高（h2 在 sm 以上是 text-5xl，比 55% 更宽一点） */
export const CALM_ZONE = { x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.8 } as const
/** 指针影响半径（px）与最大推力（px） */
export const POINTER_RADIUS = 140
export const POINTER_PUSH = 24
/** pulsesAt 输出每条脉冲的字段数：x, y, alpha, ringX, ringY, ringAlpha, ringRadius */
export const PULSE_STRIDE = 7

/** 宽面板：四个角（左 / 右三分之一 × 上 / 下边带） */
const CORNER_SLOTS = [
  { x: 0.15, y: 0.17, rx: 0.11, ry: 0.13 },
  { x: 0.85, y: 0.17, rx: 0.11, ry: 0.13 },
  { x: 0.15, y: 0.83, rx: 0.11, ry: 0.13 },
  { x: 0.85, y: 0.83, rx: 0.11, ry: 0.13 },
]
/** 中等比例（≈ 1:1 ~ 1.45:1）：上下两条边带 + 左右两条边带 */
const BAND_SLOTS = [
  { x: 0.5, y: 0.08, rx: 0.3, ry: 0.06 },
  { x: 0.5, y: 0.92, rx: 0.3, ry: 0.06 },
  { x: 0.09, y: 0.5, rx: 0.06, ry: 0.22 },
  { x: 0.91, y: 0.5, rx: 0.06, ry: 0.22 },
]
/**
 * 手机竖屏（< 0.9:1）：面板又窄又高，标题 / 段落 / 按钮几乎占满整个高度，底部没有空带，
 * 所以只放 3 簇：顶部一条扁带 + 左右两条贴边竖列（错开高度，免得像镜像）。
 */
const NARROW_SLOTS = [
  { x: 0.5, y: 0.05, rx: 0.3, ry: 0.04 },
  { x: 0.075, y: 0.42, rx: 0.05, ry: 0.2 },
  { x: 0.925, y: 0.6, rx: 0.05, ry: 0.2 },
]

export function createConstellation(options: ConstellationOptions): ConstellationModel {
  const width = Math.max(1, Math.floor(options.width))
  const height = Math.max(1, Math.floor(options.height))
  const seed = (options.seed ?? 20240) >>> 0
  const rand = mulberry32(seed)
  const nodeCount = clamp(options.nodeCount ?? (width / height < 0.9 ? 36 : width < 560 ? 40 : 46), 12, 96)

  const calm = {
    x0: width * CALM_ZONE.x0,
    y0: height * CALM_ZONE.y0,
    x1: width * CALM_ZONE.x1,
    y1: height * CALM_ZONE.y1,
  }
  const clusters = makeClusters(width, height, rand)
  const nodes = makeNodes(width, height, calm, clusters, nodeCount, rand)
  const links = makeLinks(clusters, nodes, rand)
  const pulses = makePulses(links, rand)

  return {
    width,
    height,
    seed,
    calm,
    clusters,
    nodes,
    links,
    pulses,
    positions: new Float32Array(nodes.length * 2),
    settled: new Float32Array(nodes.length),
    linkAlpha: new Float32Array(links.length),
    linkLength: new Float32Array(links.length),
    pulseData: new Float32Array(pulses.length * PULSE_STRIDE),
  }
}

/**
 * 节点当前位置：lerp(漫游位置, 目标, ease(progress))。
 * 漫游用按 seed 哈希的 value noise，随时间连续、随节点独立；幅度随 progress 淡出，
 * 到位后只剩不到 1px 的呼吸，让星座不至于死板。
 */
export function layoutAt(
  model: ConstellationModel,
  progress: number,
  /** 秒 */
  time: number,
  pointer?: ConstellationPointer,
  out: Float32Array = model.positions,
): Float32Array {
  const p = clamp01(progress)
  const { nodes, seed, settled } = model
  const strength = pointer ? clamp01(pointer.strength ?? 1) : 0
  for (const node of nodes) {
    const i = node.index
    const e = easeInOut(clamp01((p - node.delay) / (1 - node.delay)))
    settled[i] = e
    const amp = node.driftRadius * (1 - e)
    // 极坐标漂移：角度和半径各吃一路噪声，合成后幅度严格 ≤ amp，散落阶段才不会飘出面板
    const angle = valueNoise(time * node.driftSpeed + node.phase, i * 7.31, seed) * Math.PI * 2
    const radius = amp * valueNoise(time * node.driftSpeed * 0.7 + node.phase * 1.3, i * 7.31, seed ^ 0x9e3779b9)
    let x = node.scatter.x + Math.cos(angle) * radius
    let y = node.scatter.y + Math.sin(angle) * radius
    x += (node.target.x - x) * e
    y += (node.target.y - y) * e
    const breath = 0.6 * e
    x += Math.sin(time * 1.3 + node.phase) * breath
    y += Math.cos(time * 1.1 + node.phase * 1.7) * breath

    if (pointer && strength > 0) {
      const dx = x - pointer.x
      const dy = y - pointer.y
      const d2 = dx * dx + dy * dy
      if (d2 < POINTER_RADIUS * POINTER_RADIUS) {
        // 轻轻推开：离指针越近推得越多，上限 POINTER_PUSH
        const d = Math.sqrt(d2) || 0.001
        const f = 1 - d / POINTER_RADIUS
        const push = POINTER_PUSH * f * f * strength
        x += (dx / d) * push
        y += (dy / d) * push
      }
    }
    // 漂移 + 指针推力叠加后仍要留在面板内（裁掉的只是亚像素级的边角，不会堆成一排）
    out[i * 2] = clamp(x, 0, model.width)
    out[i * 2 + 1] = clamp(y, 0, model.height)
  }
  return out
}

/**
 * 每条链路当前的 alpha 与长度。alpha 随 progress 增长：先等自己的 reveal 阈值，
 * 再按「被拉伸的程度」减淡——节点还没归位时链路很长很淡，归位后才清晰。
 */
export function linksAt(
  model: ConstellationModel,
  positions: Float32Array,
  progress: number,
  alphaOut: Float32Array = model.linkAlpha,
  lengthOut: Float32Array = model.linkLength,
): void {
  const p = clamp01(progress)
  const { links } = model
  for (let i = 0; i < links.length; i++) {
    const link = links[i]
    const ax = positions[link.a * 2]
    const ay = positions[link.a * 2 + 1]
    const bx = positions[link.b * 2]
    const by = positions[link.b * 2 + 1]
    const dist = Math.hypot(bx - ax, by - ay)
    const appear = clamp01((p - link.reveal) / 0.25)
    const stretch = dist / Math.max(link.targetLength, 1)
    const lenFade = clamp01(2.2 - stretch)
    alphaOut[i] = (0.16 + 0.26 * link.strength) * appear * lenFade
    lengthOut[i] = dist
  }
}

/**
 * 当前活跃的脉冲，写进 model.pulseData（每条 PULSE_STRIDE 个数），返回条数。
 * 链路成形（progress ≥ 0.6）之后才有消息在跑。
 */
export function pulsesAt(
  model: ConstellationModel,
  positions: Float32Array,
  progress: number,
  /** 秒 */
  time: number,
): number {
  const gate = clamp01((clamp01(progress) - 0.6) / 0.3)
  if (gate <= 0) return 0
  const { pulses, links, pulseData } = model
  const timeMs = time * 1000
  let count = 0
  for (const pulse of pulses) {
    const tau = (((timeMs - pulse.start) % pulse.period) + pulse.period) % pulse.period
    if (tau >= pulse.duration) continue
    const link = links[pulse.link]
    const local = pulse.reverse ? 1 - tau / pulse.duration : tau / pulse.duration
    const ax = positions[link.a * 2]
    const ay = positions[link.a * 2 + 1]
    const bx = positions[link.b * 2]
    const by = positions[link.b * 2 + 1]
    const o = count * PULSE_STRIDE
    pulseData[o] = ax + (bx - ax) * local
    pulseData[o + 1] = ay + (by - ay) * local
    pulseData[o + 2] = gate * Math.sin(local * Math.PI)
    // 抵达光环：行程最后 18% 在终点炸开一圈
    const ringK = clamp01((local - 0.82) / 0.18)
    const destX = pulse.reverse ? ax : bx
    const destY = pulse.reverse ? ay : by
    pulseData[o + 3] = destX
    pulseData[o + 4] = destY
    pulseData[o + 5] = ringK > 0 ? gate * (1 - ringK) * 0.9 : 0
    pulseData[o + 6] = 3 + ringK * 9
    count++
  }
  return count
}

// ---------------------------------------------------------------- 内部工具

function makeClusters(width: number, height: number, rand: () => number): ConstellationCluster[] {
  const aspect = width / height
  const template = aspect >= 1.45 ? CORNER_SLOTS : aspect >= 0.9 ? BAND_SLOTS : NARROW_SLOTS
  return template.map((slot, index) => {
    const jx = (rand() - 0.5) * 0.04
    const jy = (rand() - 0.5) * 0.04
    const jr = 0.85 + rand() * 0.3
    return {
      index,
      x: (slot.x + jx) * width,
      y: (slot.y + jy) * height,
      rx: slot.rx * jr * width,
      ry: slot.ry * jr * height,
    }
  })
}

function makeNodes(
  width: number,
  height: number,
  calm: ConstellationModel['calm'],
  clusters: readonly ConstellationCluster[],
  nodeCount: number,
  rand: () => number,
): ConstellationNode[] {
  const margin = 8
  const minDist = Math.max(12, Math.min(18, Math.min(width, height) * 0.04))
  // 节点数尽量均分到各簇，余数按 seed 打乱后分给前几个
  const perCluster = clusters.map(() => Math.floor(nodeCount / clusters.length))
  for (let r = 0; r < nodeCount % clusters.length; r++) perCluster[(r + Math.floor(rand() * clusters.length)) % clusters.length]++

  const nodes: ConstellationNode[] = []
  const placed: { x: number; y: number; cluster: number }[] = []
  clusters.forEach((cluster, ci) => {
    const count = perCluster[ci]
    for (let k = 0; k < count; k++) {
      let x = cluster.x
      let y = cluster.y
      let ok = false
      // 椭圆内随机取样，稍微偏向簇心；落进中央留白区 / 太靠近同簇节点 / 出界的都重采样
      for (let attempt = 0; attempt < 24 && !ok; attempt++) {
        const theta = rand() * Math.PI * 2
        const r = rand() ** 0.75
        x = cluster.x + Math.cos(theta) * r * cluster.rx
        y = cluster.y + Math.sin(theta) * r * cluster.ry
        ok =
          x >= margin &&
          x <= width - margin &&
          y >= margin &&
          y <= height - margin &&
          !insideCalm(calm, x, y, 6) &&
          !placed.some((o) => o.cluster === ci && Math.hypot(o.x - x, o.y - y) < minDist)
      }
      if (!ok) {
        // 实在放不下（面板特别小）：夹到留白区外侧最近的一条边上
        const fixed = pushOutOfCalm(calm, x, y, 8)
        x = clamp(fixed.x, margin, width - margin)
        y = clamp(fixed.y, margin, height - margin)
      }
      const hub = k === 0 || (k === 1 && rand() < 0.5)
      nodes.push({
        index: nodes.length,
        cluster: ci,
        scatter: { x: 0, y: 0 },
        target: { x, y },
        radius: hub ? 2.3 + rand() * 0.5 : 1.3 + rand() * 0.8,
        driftRadius: 14 + rand() * 18,
        driftSpeed: 0.12 + rand() * 0.14,
        phase: rand() * 100,
        delay: rand() * 0.28,
        weight: hub ? 1 : 0.55 + rand() * 0.45,
      })
      placed.push({ x, y, cluster: ci })
    }
  })

  // 漫游起点：整块面板上做 Mitchell best-candidate，散得均匀，像一片噪点而不是几坨。
  // 采样区比面板四周再缩进一个最大漂移半径，散落阶段加上漂移也不会贴边
  const driftMax = 32
  const scatters: { x: number; y: number }[] = []
  for (const node of nodes) {
    let best = { x: width / 2, y: height / 2 }
    let bestDist = -1
    for (let c = 0; c < 4; c++) {
      const cx = margin + driftMax + rand() * Math.max(1, width - (margin + driftMax) * 2)
      const cy = margin + driftMax + rand() * Math.max(1, height - (margin + driftMax) * 2)
      let nearest = Infinity
      for (const s of scatters) nearest = Math.min(nearest, Math.hypot(s.x - cx, s.y - cy))
      if (nearest > bestDist) {
        bestDist = nearest
        best = { x: cx, y: cy }
      }
    }
    scatters.push(best)
    node.scatter = { x: best.x, y: best.y }
  }
  return nodes
}

function makeLinks(
  clusters: readonly ConstellationCluster[],
  nodes: readonly ConstellationNode[],
  rand: () => number,
): ConstellationLink[] {
  const links: ConstellationLink[] = []
  const seen = new Uint8Array(nodes.length * nodes.length)
  const degree = new Uint8Array(nodes.length)
  clusters.forEach((cluster, ci) => {
    const members = nodes.filter((n) => n.cluster === ci)
    const span = Math.max(cluster.rx, cluster.ry, 1)
    for (const node of members) {
      const neighbours = members
        .filter((o) => o !== node)
        .map((o) => ({ o, d: Math.hypot(o.target.x - node.target.x, o.target.y - node.target.y) }))
        .sort((a, b) => a.d - b.d)
      // 每个节点连最近的 3 个（枢纽 4 个）；度数上限 4：既像星座又不是毛线团，总量落在 60–90
      const wanted = node.weight >= 1 ? 4 : 3
      let added = 0
      for (const { o, d } of neighbours) {
        if (added >= wanted) break
        const a = Math.min(node.index, o.index)
        const b = Math.max(node.index, o.index)
        if (seen[a * nodes.length + b]) continue
        if (degree[a] >= 4 || degree[b] >= 4) continue
        seen[a * nodes.length + b] = 1
        degree[a]++
        degree[b]++
        links.push({
          a,
          b,
          cluster: ci,
          strength: clamp(1 - 0.5 * (d / span), 0.5, 1),
          // 0.28..0.75 再加 0.25 的淡入：progress = 1 时所有链路都已经完整显形
          reveal: 0.28 + rand() * 0.47,
          targetLength: d,
        })
        added++
      }
    }
  })
  return links
}

function makePulses(links: readonly ConstellationLink[], rand: () => number): ConstellationPulse[] {
  const pulses: ConstellationPulse[] = []
  links.forEach((_link, i) => {
    const n = rand() < 0.7 ? 1 : rand() < 0.3 ? 2 : 0
    for (let k = 0; k < n; k++) {
      pulses.push({
        link: i,
        start: rand() * 10000,
        duration: 1500 + rand() * 1500,
        period: 8000 + rand() * 8000,
        reverse: rand() < 0.5,
      })
    }
  })
  return pulses
}

function insideCalm(calm: ConstellationModel['calm'], x: number, y: number, pad: number): boolean {
  return x > calm.x0 - pad && x < calm.x1 + pad && y > calm.y0 - pad && y < calm.y1 + pad
}

/** 把点推到留白区外侧最近的一条边 */
function pushOutOfCalm(calm: ConstellationModel['calm'], x: number, y: number, pad: number) {
  const candidates = [
    { x: calm.x0 - pad, y },
    { x: calm.x1 + pad, y },
    { x, y: calm.y0 - pad },
    { x, y: calm.y1 + pad },
  ]
  let best = candidates[0]
  for (const c of candidates) {
    if (Math.hypot(c.x - x, c.y - y) < Math.hypot(best.x - x, best.y - y)) best = c
  }
  return best
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

/** smoothstep：起步 / 收尾都缓 */
function easeInOut(t: number): number {
  return t * t * (3 - 2 * t)
}

/** mulberry32：32 位种子的紧凑 PRNG */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 基于 seed 的 2D value noise，输出 0..1，连续、确定 */
function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, seed)
  const b = hash2(ix + 1, iy, seed)
  const c = hash2(ix, iy + 1, seed)
  const d = hash2(ix + 1, iy + 1, seed)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}
