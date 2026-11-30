# 动画与图形分工说明

落地页（`/`）同时用了几个动画 / 图形库。这份文档说明「谁负责什么、为什么这么分、各自的代价」，
加新效果之前先对照一下，别让某个库越界去干别的库更擅长的事。

## 分工

| 场景 | 用什么 | 落地页里的例子 | 代码位置 |
|------|--------|----------------|----------|
| 首帧就要在位 | CSS keyframes / transition | hero 标题、描述、按钮入场 | `src/styles/globals.css`（`@keyframes hero-rise` 等） |
| React 组件层的过渡与手势 | Motion（`motion/react`） | 主题按钮高亮块 spring 平移、CTA 磁吸与按压回弹、画布淡入 | `src/features/landing/components/{LandingControls,HeroActions,MotionAppLink,DownloadCenter}.tsx` |
| 滚动编排 | GSAP + ScrollTrigger | 区块滚入显现、下载面板的滚动进度（`scrub`） | `LandingGsapOrchestrator.tsx`、`useScrollDrive.ts` |
| SVG 线稿 | anime.js | 功能卡图标描边画出、受限设备上的星座静帧 | `draw/useDrawOnReveal.ts`、`constellation/ConstellationFallback.tsx` |
| 生成式画布 | p5.js | 下载面板的「对话星座」 | `constellation/{constellation,constellationSketch,ConstellationCanvas}.tsx` |
| 全站三维背景 | three.js | 落地页和应用内的信号场 | `src/components/three/GlobalThreeBackdrop.tsx` |

几条硬规则：

- CSS 动画只负责「首帧」。它不依赖 JS，SSR 出来就能播，也不要在 hydration 之后再让 JS 去改首帧状态。
- 落地页里 Motion 只做组件层的事，并且一律写 `m.*`，包在 `LandingPage.tsx` 的 `<LazyMotion features={domAnimation} strict>` 里。
  `strict` 之下写 `motion.*` 会在开发期报错——这是有意的：完整的 `motion` 组件会把拖拽、布局投影一并带上。
  高亮块用的是按槽位平移（`animate={{ x }}`），不是 `layoutId`，同理。
- GSAP 在落地页只管滚动。不要再用 `gsap.from(autoAlpha: 0)` 去做 hero 入场——内容先可见再消失，会闪。
- anime.js 只碰 SVG 的 `stroke-dashoffset`，不碰 DOM 布局。
- p5 / three.js 这类重库只在「接近视口 + 设备扛得住」时才加载，画布不可交互（`pointer-events: none`）。

## 加载方式与体积

下面的 gzip 是本地 `gzip -9` 的估算值，线上是 brotli，会略小。

| 库 | 进首屏的量 | 按需加载的量 | 什么时候加载 |
|----|-----------|-------------|-------------|
| Motion | 约 138 KB（raw）/ 46 KB（gzip） | — | 首屏（落地页组件依赖） |
| GSAP + ScrollTrigger | 约 70 KB / 27 KB + 43 KB / 18 KB | — | 首屏（原本就有） |
| anime.js | 0 | 117 KB / 40 KB | 空闲时预取（`requestIdleCallback`），功能卡滚入前就绪 |
| p5.js | 0 | 428 KB / 129 KB（`p5/core` + `p5/color` + `p5/shape` + `p5/math`） | 下载面板距视口 200px 以内才 `import()` |
| three.js | 0 | 538 KB / 139 KB | 空闲时（原本就有） |

落地页首屏合计：接入 Motion 之前约 907 KB（raw）/ 262 KB（gzip），之后约 1.07 MB / 317 KB。
多出来的就是 Motion 那一块——用 React 组件做 spring 和手势的代价。p5 和 anime.js 都不在首屏，也不进 Service Worker 预缓存。

设备判断统一走 `src/lib/deviceCapability.ts` 的 `backdropBlockedByDevice()`：省流量模式、`deviceMemory < 4`、
或者「粗指针 + 宽度 < 1024」（手机、平板）都算扛不住。命中时不加载 p5 / three.js，星座改用 anime.js 描边的 SVG 静帧。

`prefers-reduced-motion` 或设置里关掉动画时：hero 入场直接到位，GSAP 不启动滚动效果，anime.js 不加载，p5 只画一帧。

## 关于 p5 的补丁

p5 2.4.0 在模块求值时会先请求 `./<语言>.json`，失败后再去 `cdn.jsdelivr.net` 拉界面文案的翻译——每次打开页面两条 404，还是一个指向第三方的请求。
`patches/p5@2.4.0.patch`（`package.json` 的 `patchedDependencies`）把这段去掉了，英文文案本来就内建。
升级 p5 后记得 `bun patch p5` 重新生成，并到浏览器里确认没有这两条请求。

## 加效果的检查单

1. 这个效果归哪个库？对照上面的表，别混。
2. 首帧需不需要它？需要就写 CSS，不要等 JS。
3. 有没有尊重 `reduce-motion`（媒体查询 + `html.reduce-motion` + 设置里的动画开关）？
4. 重不重？重的话用 `import()`，并过一遍 `backdropBlockedByDevice()`。
5. 会不会引起布局位移？能只动 `transform` / `opacity` 就别动别的。
6. 有没有测试？至少覆盖「禁用动画时的终态」和「开关 / 状态正确」，不断言动画帧。

## 测试

- `happy-dom` 里 Motion 和 GSAP 的动画都不会推进，测试断言的是目标状态（例如 `LandingControls.test.tsx` 里把 `m.span` 换成记录 `animate.x` 的普通 `span`）。
- 落地页相关测试：`src/features/landing/components/__tests__/`、`draw/__tests__/`、`constellation/__tests__/`。
- 构建机核多，跑 `vitest` 记得 `--maxWorkers=6` 左右，并带 `NODE_ENV=test`。

## 已知待办

- 全站 three.js 背景层在内容之上（`fixed` + `z-20`），线框和小方块会压在下载面板的文字上。这是接入这几个库之前就有的样子，要改得动 `GlobalThreeBackdrop` 的层叠关系，需要单独设计。
- 下载面板的标题和正文目前复用了 hero 的文案，两个区块说的是同一句话。
