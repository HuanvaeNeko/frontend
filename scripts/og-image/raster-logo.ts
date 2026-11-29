// 用 headless Chromium 把 public/logo.svg 栅格化成透明背景 PNG。
// Pillow 不能直接渲染 SVG，所以先用 Playwright（bun 自带 node 兼容层）把 SVG 画到 <img> 上再截图。
// 浏览器二进制沿用 ~/.cache/ms-playwright 里已安装的版本，绝不触发下载。
//
// 用法：bun scripts/og-image/raster-logo.ts [输出路径]
// 默认输出到 node_modules/.cache/og-image/logo-512.png（已被 git 忽略）
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dir, '../..')
const SVG_PATH = path.join(ROOT, 'public/logo.svg')
// 视口 256 × 设备像素比 2 = 512px 位图，足够 1200x630 分享图里 ~150px 的 logo 以 2x/3x 显示
const VIEWPORT = 256
const SCALE = 2

const outPath = process.argv[2] ?? path.join(ROOT, 'node_modules/.cache/og-image/logo-512.png')

// 以 data: URL 内嵌 SVG，避免 about:blank 页面加载 file:// 资源被 Chromium 拦截
const svg = readFileSync(SVG_PATH, 'utf8')
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`

mkdirSync(path.dirname(outPath), { recursive: true })

const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: VIEWPORT, height: VIEWPORT },
    deviceScaleFactor: SCALE,
  })
  await page.setContent(
    `<!doctype html><html><head><style>
      html, body { margin: 0; padding: 0; background: transparent; }
      img { display: block; width: ${VIEWPORT}px; height: ${VIEWPORT}px; }
    </style></head><body><img alt="logo" src="${dataUrl}"></body></html>`,
  )
  await page.evaluate(() => {
    const img = document.querySelector('img')
    if (!img) throw new Error('img not found')
    return img.complete && img.naturalWidth > 0
      ? Promise.resolve()
      : new Promise<void>((resolve, reject) => {
          img.addEventListener('load', () => resolve())
          img.addEventListener('error', () => reject(new Error('logo.svg 加载失败')))
        })
  })
  // omitBackground 保留 SVG 的透明背景，只保留图形本身
  await page.locator('img').screenshot({ path: outPath, omitBackground: true })
} finally {
  await browser.close()
}

console.log(`已生成 ${path.relative(ROOT, outPath)} (${VIEWPORT * SCALE}x${VIEWPORT * SCALE})`)
