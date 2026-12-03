# 正式界面：Apple HIG 与 Liquid Glass（`/app/*`）

2026-11-30 起登录后的全部页面（`/app/*`）都由 `src/features/hig` 渲染：同一份业务代码（store、hook、API、i18n 都不复刻），外观按 Apple Human Interface Guidelines 做，控制层全面使用 Liquid Glass。旧的 `/ui/*` 预览地址 308 到对应的正式路径（`/ui` → `/app/chat`，`/ui/ai` → `/app/ai-chat`，其余 `/ui/x` → `/app/x`）。

- 入口：`/app/chat`（未登录会跳到 `/app/login`）
- 覆盖：登录 / 注册、会话列表、联系人（好友 / 群 / 申请 / 好友详情 / 群管理）、聊天窗口、设置（外观 / 通知 / 账户 / 设备 / 应用 / 关于）、个人资料、AI 助手、文件、会议大厅、视频会议（含访客加入）、机器人、小程序与 OAuth 客户端、OAuth 授权页
- 旧界面代码已经删除（2026-12-04）：`src/components/ui` 下的 shadcn 风格基础组件、`src/components/shell`、各 feature 下未被路由引用的旧页面组件与旧路由模块，以及只被它们使用的 i18n 文案和依赖。`src/components` 现在只剩 HIG 仍在用的 `ui/markdown.tsx`、`ui/file-preview*.tsx`、`ui/button.tsx`、`shell/useShellFold.ts`，以及 `common/`、`providers/`、`three/`

## 液态玻璃放在哪

Apple 的规则是：Liquid Glass 是**功能层**，只给控制和导航用（标签栏、侧栏、工具栏、按钮、菜单、弹层）；**内容层**永远是实色或标准材质，玻璃不叠玻璃。

| 位置 | 做法 |
| --- | --- |
| 壁纸 | `.hig-wallpaper`：几团柔和的渐变色，明暗各一套，整窗铺底 |
| 桌面导航轨 / 列表栏 | `LiquidGlass`（regular）：磨砂 + 高光边 + 内阴影，Chromium 下再加 `feDisplacementMap` 位移透镜 |
| 手机标签栏 | `LiquidGlass` 浮在内容之上，选中块用 Motion `layoutId` 滑动 |
| 聊天输入栏、搜索、工具按钮组 | 浮在内容上的 `LiquidGlass` 胶囊 |
| 菜单、Sheet、Alert、Toast | 弹层都是玻璃（它们本来就浮在内容之上） |
| 内容窗格、设置分组、气泡 | 实色（`--bg` / `--bg-grouped-secondary` / `--fill-*`），不用玻璃 |

两个变体：`regular` 给文字多的玻璃（侧栏、菜单、弹层），`clear` 只用在媒体之上（带 `dim` 时叠一层 35% 压暗）。着色（`tinted`）只留给需要强调的按钮。

## 目录

```
src/features/hig/
├── design/          设计系统（纯展示，不含业务）
│   ├── hig.css      令牌 + 全部组件类（作用域 .hig）
│   ├── LiquidGlass.tsx  玻璃容器 + 位移透镜
│   ├── Button / IconButton / Text / TextField / SearchField / Toggle
│   ├── SegmentedControl / Section / Row / Avatar / Badge / Dot
│   ├── Menu / Sheet / Alert / Toaster / Toolbar / ScrollEdge / TabBar
│   └── index.ts     统一出口
├── framework/       壳：UiRoot、UiShell、路由常量、启动副作用、toast 封装
├── files/ meeting/ bots/ miniapps/ oauth/   文件、会议大厅与视频会议、机器人、小程序与 OAuth 客户端、授权页
├── chat/            ChatPage（桌面：列表栏 + 窗口；手机：二选一）
├── chat-list/       会话列表栏、联系人页、加好友 / 建群 / 加群弹窗
├── chat-window/     聊天窗口、气泡、输入栏、图片 / 视频 / 文件消息
├── auth/ settings/ profile/ ai/
```

路由文件在 `src/app/routes/ui*.tsx`（文件名沿用预览时期），只负责把 URL 映射到页面组件；整棵 `/app` 子树挂在 `routes/ui.tsx` 这个布局下。页面的中英文文案优先走 `src/i18n`，少数页面还有组件内的文本表。

## 令牌

全部定义在 `hig.css` 的 `.hig` 根上，暗色在 `[data-theme='dark']`：

- 颜色：系统色 `--sys-red … --sys-gray6`、标签 `--label*`、分隔线 `--separator*`、填充 `--fill*`、背景 `--bg*`、标准材质 `--material-*`
- 强调色：`--tint`，默认 `var(--sys-blue)`；想换回品牌蓝只改这一行
- 玻璃：`--glass-bg / blur / saturate / brightness / rim / edge / shadow`，clear 变体另有 `--glass-clear-*`
- 圆角（同心）：胶囊 `--r-capsule`、控件 14、输入框 12、分组 26、弹层 18、Sheet 28、窗口 22、气泡 18
- 字体：系统字体栈 `--font`（SF → PingFang SC → …），不加载网络字体；字号走 macOS 文本样式（26 / 22 / 17 / 15 / 13 / 12 / 11 / 10），手机断点自动换成 iOS 的特大标题一档
- 动效：`--ease-sheet`、`--dur-*`；`prefers-reduced-motion`、设置里的「动画效果」关闭、`prefers-reduced-transparency`（或 `[data-reduce-transparency='true']`）都会生效——降低透明度时玻璃退成实色

## 位移透镜是什么

真机的 Liquid Glass 会让玻璃边缘后面的内容发生折射。网页里只有 Chromium 支持 `backdrop-filter: url(#filter)`，所以做成可选：

- `<LiquidGlass lens>`：按元素尺寸和圆角生成一张位移图（画布绘制圆角矩形的距离场，取梯度），再通过 `feDisplacementMap` 作用在背景上；尺寸变化用 ResizeObserver 跟随
- 只给小尺寸控件用（导航轨、标签栏、输入栏、工具按钮组）；大面板不开，免得模糊发糊
- 不支持或开启「降低透明度」时自动只剩磨砂

## 无障碍

- 玻璃上的文字始终用 `--label` / `--label-secondary`，保证对比度；不用纯白字压在浅色玻璃上
- 焦点：`:focus-visible` 有一圈 tint 色焦点环；菜单、Sheet 支持方向键 / Escape，焦点进弹层后能回到触发器
- 所有图标按钮都带 `aria-label`；徽标带读屏文字
- 动效可以整体关掉（见上面的令牌）

## 加载

`/app` 的首帧是服务端渲染的整棵树：壳、启动骨架、登录页都在 HTML 里，不等 JS。启动骨架按真壳的断点规则画（桌面 导航 + 玻璃侧栏 + 内容；平板 导航 + （列表 | 内容）；手机 （列表 | 内容）+ 标签栏），骨架里带真文字（页面标题、会话类型、空态提示）——灰块不算 FCP，也让读者一眼知道这是哪一页。

启动链路上的几处并行（都在 `src/features/hig/framework` 与 `src/features/auth/api/sessionPrefetch.ts`）：

- `root.tsx` 在入口脚本前内联一段静态脚本先发 `/api/session`，`restoreSession()` 复用那一次请求（15 秒内有效，只用一次），不再等 React 水合完才问
- 深链打开会话时只凭 URL 拼出临时会话先挂聊天窗，`/api/messages` 和好友 / 群列表并行；资料到了原地换成真会话，不多拉一次
- 列表、消息区的加载态是同形状的骨架，不是整栏转圈
- Service Worker 推迟 3 秒注册，首访时它的预缓存不和首批接口请求抢带宽
- 源站按 `Accept-Encoding` 压缩 HTML 与构建产物（`server/compression.ts`）；接口、SSE、代理文件不动

本地预览（节流 4x CPU / 10 Mbps，登录态冷启动）的参考数字，优化前 → 后：

| | 前 | 后 |
| --- | --- | --- |
| 首次内容绘制 | 940 ms（一个转圈） | ~400 ms（骨架 + 真文字） |
| 会话列表第一行 | 1800 ms | ~1280 ms |
| 打开会话后第一条消息 | 1980 ms | ~1350 ms |
| `/app/chat`（原 `/ui/chat`）首屏传输量 | 1.23 MB | 359 KB |

SSR 出来的表单（登录、注册、访客入会）在脚本水合完成前先把输入框置为 `disabled`（`useHydrated()`）：水合前敲进去的字 React 接不上，会被拉回空字符串。

剩下的瓶颈是启动 JS 的体积（React + Motion、`entry.client`、`components`、`translate`、`globals.css`），要再快就得把 store / 接口客户端按路由拆包，这里没动。

## 本地预览

```bash
bun run build
# 假后端（测试夹具）+ 预览服务
FAKE_BACKEND_PORT=39873 bun run tests/fixtures/fake-backend.ts &
PORT=3170 SESSION_COOKIE_SECURE=false \
BFF_UPSTREAM_HTTP=http://127.0.0.1:39873 BFF_UPSTREAM_WS=ws://127.0.0.1:39873 \
bun run start
# 打开 http://localhost:3170/app/chat ，账号 alice / correct-horse
```

## 测试

设计组件和壳有 vitest 单测（`src/features/hig/**/__tests__`）。happy-dom 下动画不推进、`getBoundingClientRect` 全是 0，断言只看 DOM 结构和 `data-*` 状态。跑的时候限并发：`NODE_ENV=test bunx vitest run src/features/hig --maxWorkers=4`。

## 已知待办

- 字体在非 Apple 平台上退到系统无衬线，字形与 SF 有差别
- 位移透镜只有 Chromium 有，Firefox / Safari 只剩磨砂
- 主题编辑器没有移植（旧界面的主题编辑器已随旧界面一起删除）
- 启动 JS 体积是下一个瓶颈（见「加载」）；`globals.css` 整张表仍在首屏样式里，待拆分瘦身
- 设计系统的 `Menu` 不会向上翻开，手机标签栏「更多」菜单的向上展开是用 CSS 写死的偏移
- 导航轨「联系人」角标只数好友申请，不含群邀请
