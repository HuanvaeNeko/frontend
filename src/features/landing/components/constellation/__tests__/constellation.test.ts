import { describe, expect, it } from 'vitest'
import {
  CALM_ZONE,
  POINTER_PUSH,
  POINTER_RADIUS,
  PULSE_STRIDE,
  createConstellation,
  layoutAt,
  linksAt,
  pulsesAt,
} from '../constellation'
import type { ConstellationModel } from '../constellation'

const SIZES = [
  { width: 360, height: 420 }, // 手机竖屏面板
  { width: 768, height: 520 }, // 桌面面板
  { width: 342, height: 456 }, // 390px 手机上的实际面板尺寸
]

function allFinite(arr: Float32Array): boolean {
  for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) return false
  return true
}

function inside(model: ConstellationModel, positions: Float32Array): boolean {
  for (let i = 0; i < model.nodes.length; i++) {
    const x = positions[i * 2]
    const y = positions[i * 2 + 1]
    if (x < 0 || y < 0 || x > model.width || y > model.height) return false
  }
  return true
}

describe('createConstellation —— 确定性模型', () => {
  it.each(SIZES)('同 seed 完全一致，不同 seed 不同 ($width×$height)', ({ width, height }) => {
    const a = createConstellation({ width, height, seed: 7 })
    const b = createConstellation({ width, height, seed: 7 })
    const c = createConstellation({ width, height, seed: 8 })
    expect(a.nodes.map((n) => [n.target.x, n.target.y, n.scatter.x, n.scatter.y])).toEqual(
      b.nodes.map((n) => [n.target.x, n.target.y, n.scatter.x, n.scatter.y]),
    )
    expect(a.links).toEqual(b.links)
    expect(a.pulses).toEqual(b.pulses)
    expect(a.nodes.map((n) => n.target.x)).not.toEqual(c.nodes.map((n) => n.target.x))

    const pa = layoutAt(a, 0.4, 3.2)
    const pb = layoutAt(b, 0.4, 3.2)
    expect(Array.from(pa)).toEqual(Array.from(pb))
  })

  it.each(SIZES)('节点 36–48 个、簇 3–4 个、每个节点都有簇 ($width×$height)', ({ width, height }) => {
    const model = createConstellation({ width, height })
    expect(model.nodes.length).toBeGreaterThanOrEqual(36)
    expect(model.nodes.length).toBeLessThanOrEqual(48)
    expect(model.clusters.length).toBeGreaterThanOrEqual(3)
    expect(model.clusters.length).toBeLessThanOrEqual(4)
    for (const node of model.nodes) {
      expect(node.cluster).toBeGreaterThanOrEqual(0)
      expect(node.cluster).toBeLessThan(model.clusters.length)
      expect(Number.isFinite(node.target.x)).toBe(true)
      expect(Number.isFinite(node.scatter.x)).toBe(true)
    }
  })

  it.each(SIZES)('任意 progress / time 下位置有限且在面板内 ($width×$height)', ({ width, height }) => {
    const model = createConstellation({ width, height })
    for (const progress of [0, 0.1, 0.5, 0.9, 1]) {
      for (const time of [0, 1.7, 42.5, 9999]) {
        const positions = layoutAt(model, progress, time)
        expect(allFinite(positions)).toBe(true)
        expect(inside(model, positions)).toBe(true)
        expect(model.settled.length).toBe(model.nodes.length)
      }
    }
  })

  it.each(SIZES)('progress 0 → 散落在漫步点上，progress 1 → 精确落到目标点 ($width×$height)', ({ width, height }) => {
    const model = createConstellation({ width, height })
    const scattered = layoutAt(model, 0, 5)
    for (let i = 0; i < model.nodes.length; i++) {
      const node = model.nodes[i]
      const dx = scattered[i * 2] - node.scatter.x
      const dy = scattered[i * 2 + 1] - node.scatter.y
      // 0 时只剩闲暇漂移，幅度不超过 driftRadius
      expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(node.driftRadius + 0.01)
      expect(model.settled[i]).toBe(0)
    }

    const settledPos = layoutAt(model, 1, 5)
    let maxDeviation = 0
    for (let i = 0; i < model.nodes.length; i++) {
      const node = model.nodes[i]
      maxDeviation = Math.max(
        maxDeviation,
        Math.hypot(settledPos[i * 2] - node.target.x, settledPos[i * 2 + 1] - node.target.y),
      )
      expect(model.settled[i]).toBe(1)
    }
    // 归位后只剩亚像素级呼吸
    expect(maxDeviation).toBeLessThan(1)
  })

  it('progress 单调推进：节点离目标越来越近', () => {
    const model = createConstellation({ width: 768, height: 520 })
    const distance = (progress: number) => {
      const positions = layoutAt(model, progress, 0)
      let total = 0
      for (let i = 0; i < model.nodes.length; i++) {
        total += Math.hypot(positions[i * 2] - model.nodes[i].target.x, positions[i * 2 + 1] - model.nodes[i].target.y)
      }
      return total
    }
    const d0 = distance(0)
    const d5 = distance(0.5)
    const d1 = distance(1)
    expect(d0).toBeGreaterThan(d5)
    expect(d5).toBeGreaterThan(d1)
  })

  it('链路只在簇内、每节点最多连 3–4 条近邻、总量约 60–90', () => {
    for (const { width, height } of SIZES) {
      const model = createConstellation({ width, height })
      const degree = new Array<number>(model.nodes.length).fill(0)
      for (const link of model.links) {
        const a = model.nodes[link.a]
        const b = model.nodes[link.b]
        expect(a.cluster).toBe(b.cluster)
        expect(link.cluster).toBe(a.cluster)
        expect(link.a).toBeLessThan(link.b)
        expect(link.strength).toBeGreaterThan(0)
        expect(link.strength).toBeLessThanOrEqual(1)
        degree[link.a]++
        degree[link.b]++
      }
      for (const d of degree) expect(d).toBeLessThanOrEqual(4)
      expect(model.links.length).toBeGreaterThanOrEqual(60)
      expect(model.links.length).toBeLessThanOrEqual(90)
      // 没有重复边
      const keys = new Set(model.links.map((l) => `${l.a}-${l.b}`))
      expect(keys.size).toBe(model.links.length)
    }
  })

  it('脉冲调度的链路索引都有效，且都从 progress 0.6 以后才出现', () => {
    const model = createConstellation({ width: 768, height: 520 })
    expect(model.pulses.length).toBeGreaterThan(0)
    for (const pulse of model.pulses) {
      expect(model.links[pulse.link]).toBeDefined()
      expect(pulse.duration).toBeLessThan(pulse.period)
      expect(pulse.start).toBeGreaterThanOrEqual(0)
    }
    layoutAt(model, 0.5, 2)
    expect(pulsesAt(model, model.positions, 0.5, 2)).toBe(0)
    layoutAt(model, 1, 2)
    // 时间轴足够长时总有脉冲在跑
    let seen = 0
    for (let t = 0; t < 20 && seen === 0; t += 0.5) seen = pulsesAt(model, model.positions, 1, t)
    expect(seen).toBeGreaterThan(0)
    expect(model.pulseData.length).toBeGreaterThanOrEqual(seen * PULSE_STRIDE)
    for (let i = 0; i < seen * PULSE_STRIDE; i++) expect(Number.isFinite(model.pulseData[i])).toBe(true)
  })
})

describe('linksAt —— 链路透明度随 progress 显现', () => {
  it('progress 0 时全部透明，progress 1 时绝大多数可见，alpha 始终在 0..1', () => {
    const model = createConstellation({ width: 768, height: 520 })
    layoutAt(model, 0, 0)
    linksAt(model, model.positions, 0)
    let visible = 0
    for (const a of model.linkAlpha) {
      expect(a).toBeLessThan(0.02)
      expect(a).toBeGreaterThanOrEqual(0)
    }
    expect(visible).toBe(0)

    layoutAt(model, 1, 0)
    linksAt(model, model.positions, 1)
    visible = 0
    for (let i = 0; i < model.links.length; i++) {
      const a = model.linkAlpha[i]
      expect(a).toBeGreaterThanOrEqual(0)
      expect(a).toBeLessThanOrEqual(0.45)
      if (a > 0.05) visible++
      expect(Number.isFinite(model.linkLength[i])).toBe(true)
      expect(model.linkLength[i]).toBeGreaterThan(0)
    }
    expect(visible).toBeGreaterThan(model.links.length * 0.9)
  })
})

describe('layoutAt —— 指针交互', () => {
  const model = createConstellation({ width: 768, height: 520 })

  it('没有指针时不影响位置', () => {
    const plain = Float32Array.from(layoutAt(model, 0.3, 1))
    const zeroStrength = Array.from(layoutAt(model, 0.3, 1, { x: 100, y: 100, strength: 0 }))
    expect(zeroStrength).toEqual(Array.from(plain))
  })

  it('远离所有节点的指针不改变任何位置', () => {
    const plain = Array.from(layoutAt(model, 0.3, 1))
    // 找一个离所有节点都 > POINTER_RADIUS 的点
    let px = -1
    let py = -1
    for (let y = 0; y < model.height && px < 0; y += 20) {
      for (let x = 0; x < model.width; x += 20) {
        const positions = layoutAt(model, 0.3, 1)
        let ok = true
        for (let i = 0; i < model.nodes.length; i++) {
          if (Math.hypot(positions[i * 2] - x, positions[i * 2 + 1] - y) <= POINTER_RADIUS) {
            ok = false
            break
          }
        }
        if (ok) {
          px = x
          py = y
          break
        }
      }
    }
    expect(px).toBeGreaterThanOrEqual(0)
    const far = Array.from(layoutAt(model, 0.3, 1, { x: px, y: py }))
    expect(far).toEqual(Array.from(plain))
  })

  it('指针附近的节点被温和推开，位移有上界且不会越过面板边界', () => {
    const plain = Float32Array.from(layoutAt(model, 0.3, 1))
    const target = model.nodes[0].target
    const pushed = layoutAt(model, 0.3, 1, { x: target.x, y: target.y })
    let maxPush = 0
    let moved = 0
    for (let i = 0; i < model.nodes.length; i++) {
      const d = Math.hypot(pushed[i * 2] - plain[i * 2], pushed[i * 2 + 1] - plain[i * 2 + 1])
      maxPush = Math.max(maxPush, d)
      if (d > 0.5) moved++
    }
    expect(moved).toBeGreaterThan(0)
    expect(maxPush).toBeLessThanOrEqual(POINTER_PUSH + 0.01)
    expect(inside(model, pushed)).toBe(true)
  })

  it('写入自定义 out 缓冲而不污染 model.positions', () => {
    const out = new Float32Array(model.positions.length)
    layoutAt(model, 0.7, 2, undefined, out)
    expect(Array.from(out)).not.toEqual(Array.from(model.positions))
  })
})

describe('中央留白区', () => {
  it.each(SIZES)('目标点落在留白区内的节点远少于四周 ($width×$height)', ({ width, height }) => {
    const model = createConstellation({ width, height })
    const { x0, y0, x1, y1 } = model.calm
    expect(x0).toBeCloseTo(width * CALM_ZONE.x0, 5)
    expect(y0).toBeCloseTo(height * CALM_ZONE.y0, 5)
    let inCalm = 0
    for (const node of model.nodes) {
      const insideCalm = node.target.x > x0 && node.target.x < x1 && node.target.y > y0 && node.target.y < y1
      if (insideCalm) inCalm++
    }
    expect(inCalm).toBeLessThan(model.nodes.length * 0.1)
    expect(inCalm).toBeLessThan(model.nodes.length - inCalm)
    // 簇心都在左右两侧或上下带
    for (const c of model.clusters) {
      const side = c.x < width * 0.35 || c.x > width * 0.65
      const band = c.y < height * 0.3 || c.y > height * 0.7
      expect(side || band).toBe(true)
    }
  })
})

describe('性能预算', () => {
  it('layoutAt + linksAt + pulsesAt 一帧 < 2 ms（768×520）', () => {
    const model = createConstellation({ width: 768, height: 520 })
    const pointer = { x: 300, y: 200, strength: 1 }
    // 预热
    for (let i = 0; i < 20; i++) {
      layoutAt(model, 0.5, i * 0.016, pointer)
      linksAt(model, model.positions, 0.5)
      pulsesAt(model, model.positions, 0.5, i * 0.016)
    }
    const N = 2000
    const t0 = performance.now()
    for (let i = 0; i < N; i++) {
      layoutAt(model, 0.5, i * 0.016, pointer)
      linksAt(model, model.positions, 0.5)
      pulsesAt(model, model.positions, 0.5, i * 0.016)
    }
    const perFrame = (performance.now() - t0) / N
    // CI 机器可能抖动，阈值放宽到 2 ms 预算的 10 倍也只是兜底，真实值在 0.05 ms 量级
    expect(perFrame).toBeLessThan(2)
  })
})
