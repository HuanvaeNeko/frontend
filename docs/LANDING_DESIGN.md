# 落地页与下载页：设计说明

2026-11-30 重做。方向：和 `/ui` 预览版同一套语言——Apple HIG + Liquid Glass（见 [HIG_PREVIEW.md](./HIG_PREVIEW.md)），网站和产品一眼看出是一家。动画 / 图形库的分工沿用 [ANIMATION.md](./ANIMATION.md)。

## 首页

```
┌ 悬浮玻璃导航（桌面居中胶囊，手机只留 logo + 菜单）
│      Huanvae Chat        功能 · 下载 · 更新日志       [登录] [打开网页版]
│
│  首屏（两栏，手机上下叠）
│  左：版本小胶囊「v1.1.55 已发布 · 10月20日」→ 更新日志
│      大标题「聊天、开会、AI 助手，在一个窗口里。」
│      一段说明 + 两颗按钮 [打开网页版] [下载客户端]
│      平台一行：Windows · macOS · Linux · Android · 网页版
│  右：真实产品窗口（玻璃侧栏 + 会话列表 + 对话），这是主视觉
│
├─ 它能做什么（滚动叙事，桌面右侧窗口钉住，左侧四步依次高亮；手机上四张卡片依次入屏时窗口切场景）
│  01 即时消息与群聊   → 窗口里消息飞入、代码块、引用
│  02 高清视频会议     → 窗口变成会议格子
│  03 AI 助手在对话里  → 窗口里 AI 正在输入、逐字回答
│  04 多端同步         → 窗口缩小，旁边出现手机框
│
├─ 还有这些（四张紧凑玻璃卡：群组管理 / 文件与媒体 / 深色模式与多语言 / 客户端源码公开，图标描边画入）
│
├─ 下载条（玻璃）：「Huanvae Chat 1.1.55 · Windows 版 · 9.3 MB [下载 Windows 版] [其他平台与安装说明]」
│
└─ 页脚：© 年份 Huanvae Chat · GitHub · 更新日志 · 语言 / 主题
```

视觉规则（都来自 `src/features/hig/design`，首页不另起一套）：

- 颜色只用 HIG 系统色（`--bg`、`--label`、`--secondary-label`、`--tint` = systemBlue），深色模式整套切换；不出现 Tailwind 的 slate/sky 调色板。
- 字体走系统栈（SF / PingFang SC），标题用 `Text` 的 title1 / largeTitle 尺寸，手机切到 iOS 的尺寸阶梯。
- 液态玻璃只放在「控件层」：导航、下载条、按钮、产品窗口的侧栏。内容区（叙事步骤、卡片正文）是普通的不透明面板，不叠玻璃。
- 壁纸用 `.hig-wallpaper`（柔和的极光色块），产品窗口后面透出来。
- 可访问性：`prefers-reduced-motion` / 设置里的「界面动画」关掉后不做滚动叙事和飞入，内容直接可见；`prefers-reduced-transparency` 下玻璃变实底。

## 动效分工（首页）

| 库 | 首页里做什么 | 怎么加载 |
| --- | --- | --- |
| CSS keyframes | 首帧入场（标题、按钮、窗口淡入上移）。`animation-fill-mode: backwards`，不闪 | `hig.css` + 首页自己的 CSS |
| Motion（`m.*` + `LazyMotion`） | 产品窗口三个场景的切换（AnimatePresence）、气泡弹入、导航选中块 `layoutId`、下载条入场 | 首页 chunk 内 |
| GSAP + ScrollTrigger | 只管滚动：桌面端钉住窗口、`scrub` 出进度交给叙事组件；`useScrollDrive` | 首次交互前空闲时动态 import |
| anime.js | 「还有这些」四张卡的图标描边画入（`useDrawOnReveal`） | 滚到卡片附近才动态 import |
| p5.js | 首屏产品窗口后面的「对话星座」（`ConstellationCanvas`），受设备能力门控 | 窗口进入视口且设备允许才动态 import |

首屏体积目标：和重做前持平或更低（首屏 modulepreload + CSS ≈ 262 KB gzip）。GSAP / anime.js / p5 都不进首屏。

## 下载页

```
返回首页
下载 Huanvae Chat
当前版本 1.1.55，发布于 2026年10月20日。           [GitHub 直连 | 国内加速（ghfast.top）]
[ Windows ] [ macOS ] [ Linux ] [ Android ] [ 网页版 / iOS ]     ← 按访客 UA 选默认页签
┌ 推荐  Huanvae-Chat-App_1.1.55_x64-setup.exe                      [ 下载 ] ┐
│ 9.3 MB · SHA-256 1c0d4b55… [复制]                                   │
│ 其他格式：…                                                         │
│ 安装说明                                                            │
│  · 下载 .exe 后双击安装，安装包自带自动更新。                          │
│  · SmartScreen 提示时点「更多信息」→「仍要运行」。                      │
└────────────────────────────────────────────────────────────────────┘
需要旧版本？在 GitHub 查看全部发布
```

数据流：

- 源站 `server/releases.ts` 拉 `api.github.com` 的最新发布，内存缓存 10 分钟；拉不到就退回上一次成功的结果（`source: 'cache'`），再不行用仓库里的快照 `src/lib/releases/fallback.json`（`source: 'fallback'`，发版后跑 `bun run scripts/releases/snapshot.ts` 更新）。
- `/downloads` 的 loader 返回 `{ release, platform }`，页面服务端直出真实链接。平台按 UA 判定，所以 **`/downloads` 的 HTML 不能进边缘缓存**（Cloudflare 那条缓存规则只缓存 `/`）。
- 首页的 loader 也返回 `release`，下载条服务端直出版本号；平台只在客户端判（首页 HTML 是边缘缓存的一份）。
- 下载源（`src/lib/releases/mirrors.ts`）：中文默认 `https://ghfast.top/` 前缀，其他语言直连；用户可切换并记住。镜像站换域名只改这一个文件。
- 浏览器里点「重试」走 `GET /api/releases/latest`（`src/app/routes/api/releases.latest.ts`，`no-store`）。
- 平台识别只看 UA（`detectPlatform`）：安卓 Chrome 的 `navigator.platform` 是 `Linux armv8l`，老代码因此给手机推 AppImage。
- `normalizeGitHubRelease` 只保留安装包本体（`.exe .msi .dmg .AppImage .deb .rpm .apk`），签名和更新器清单不给人看。
