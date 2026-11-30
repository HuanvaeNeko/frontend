# 部署指南

本项目使用 React Router 8（Framework Mode，SSR）+ Vite 8 构建，用 Bun 作为运行时，通过 Docker Compose 部署到自建 VPS，公网流量经 Cloudflare Tunnel 进出。

## 🚀 快速开始

### 本地构建 + 启动

```bash
bun install
bun run build   # 产出 build/client/ + build/server/index.js
bun run start   # 起生产服务（server/index.ts，默认监听 :3000）
```

### 用 Docker Compose 起服务

```bash
docker compose up -d --build
```

`docker-compose.yml` 定义了三个服务：`app`（Bun 生产服务）、`cloudflared`（Cloudflare Tunnel 客户端）、`edge`（出网到 Huanvae 后端的 Caddy sidecar，见下面「BFF / edge」小节）。

> ⚠️ 部署完成并通过冒烟测试后，**必须**执行 `scripts/purge-cf-cache.sh` 清掉 Cloudflare 边缘缓存的落地页 HTML，原因与步骤见「部署后清理边缘缓存」。漏掉这一步，访客最多 10 分钟内会拿到引用了已不存在 chunk 的旧 HTML。

## ☁️ 部署拓扑：VPS + Cloudflare Tunnel

```
浏览器 ──TLS──> Cloudflare 边缘 ──加密隧道──> cloudflared 容器 ──明文 HTTP──> app 容器
                                              （同一 docker 网络，不出 VPS）
```

- **TLS 终止在 Cloudflare 边缘**，证书由 CF 签发续期，`server/index.ts` 只服务明文 HTTP，不需要 Caddy / Traefik / certbot。
- **VPS 不对公网开放 80/443**：`cloudflared` 是出站建连到 CF 边缘的，`app` 容器也不 `publish` 端口到宿主机，只在 docker 内部网络上暴露给 `cloudflared` 访问。
- `docker-compose.yml` 里 `cloudflared` 用 `depends_on: { app: { condition: service_healthy } }`，保证 `app` 通过 `/healthz` 健康检查之后才开始接流量，避免部署瞬间的 502。

## 🔧 环境变量

在 VPS 上创建 `.env`（已被 `.gitignore` 覆盖，绝不提交）：

| 变量名 | 说明 | 消费方 | 示例值 |
|--------|------|--------|--------|
| `BFF_UPSTREAM_HTTP` | 上游（`edge` sidecar）HTTP 地址，BFF 转发 REST 请求的目标 | 仅服务端（运行时 `process.env`） | `http://edge:8787` |
| `BFF_UPSTREAM_WS` | 上游 WS 地址，BFF 注入 token 后代理升级的目标 | 仅服务端（运行时） | `ws://edge:8787` |
| `SESSION_DB_PATH` | 会话 SQLite 库路径，落在 `sessions` 卷里 | 仅服务端（运行时） | `/data/sessions.sqlite` |
| `SESSION_COOKIE_SECURE` | 会话 cookie 是否加 `Secure` 属性 | 仅服务端（运行时） | `"true"` |
| `VITE_SENTRY_DSN` | Sentry DSN（留空则禁用上报） | **双重**：客户端（构建期内联）+ `server/index.ts`（运行时 `process.env` 读取，服务端 Sentry 初始化） | |
| `VITE_APP_VERSION` | 版本号，用于 Sentry release 标签和版本徽标 | **双重**：客户端（构建期内联）+ `server/index.ts`（运行时 `process.env` 读取，服务端 Sentry release 标签） | `1.0.1` |
| `CF_TUNNEL_TOKEN` | Cloudflare Tunnel token（Zero Trust 控制台的隧道详情页获取） | 仅 `cloudflared` 容器（运行时） | |

> **`BFF_UPSTREAM_HTTP` / `BFF_UPSTREAM_WS` / `SESSION_DB_PATH` / `SESSION_COOKIE_SECURE` 是纯运行时变量，不是构建期变量。** `server/upstream.ts`、`server/session/index.ts` 在处理请求时读 `process.env`，不经过 Vite 的构建期内联。改这几个值只需要 `docker compose up -d`（读取新的 `environment` 并重建容器），**不需要** `--build` 重新构建镜像——这与下面 `VITE_*` 的规则正相反，两者混淆会导致改了配置却诧异"没生效"（其实重建的是不该重建的镜像），或者"重启了却没生效"（其实这几个变量该走的是重启，不是 VITE_* 那条重建规则）。四个变量的生产值见 `docker-compose.yml` 的 `app.environment`；`edge` 服务见下面的「BFF / edge」小节。
>
> **`VITE_*` 在构建时被 Vite 内联进产物，不是运行时读取。** 它们通过 `docker-compose.yml` 的 `build.args` 传给 `Dockerfile`，改这些值必须 `docker compose up -d --build` 重新构建镜像，单纯重启容器不会生效。镜像因此是环境相关的，不能"一个镜像部署到多环境"。
>
> 与此并存的是 `src/lib/apiConfig.ts` 里纯运行时的 `localStorage` 覆盖机制（用于临时切换后端），不受这条限制影响。
>
> **`VITE_SENTRY_DSN` 和 `VITE_APP_VERSION` 是例外，两边都要配置。** 上表"消费方"一栏标了双重的这两个变量，`server/index.ts` 会在容器启动时用 `process.env.VITE_SENTRY_DSN` / `process.env.VITE_APP_VERSION` 做服务端 Sentry 初始化——这是纯运行时读取，和 Vite 构建期内联是两条独立的路径。因此 `docker-compose.yml` 里 `app` 服务必须**同时**在 `build.args`（供客户端构建）和 `environment`（供服务端运行时）声明它们；只配置其中一边，另一边会静默失效——服务端只配 `build.args` 的话，容器正常启动、健康检查照常通过，但 `Sentry.init({ dsn: '' })` 永远拿到空字符串，服务端报错永远不会上报，且不会有任何报错或日志提示这一点。

## 🔀 BFF / edge：出网到 Huanvae 后端

浏览器不再直连 `api.huanvae.cn`——该域名已从客户端产物里移除（见上表），也确实连不通：它在阿里云被 ICP 备案拦截。出网分两跳：

```
app（Bun BFF）──明文 HTTP/WS，docker 网络内──> edge（Caddy sidecar）──mTLS，无 huanvae.cn SNI──> Huanvae 后端边缘
```

- **`app`** 只知道 `BFF_UPSTREAM_HTTP=http://edge:8787` / `BFF_UPSTREAM_WS=ws://edge:8787`——docker 网络内部地址，不出容器，也不出现在任何客户端产物里。
- **`edge`** 服务（`docker-compose.yml`）是 `caddy:2-alpine`，配置在 `edge/Caddyfile`：反代到 Huanvae 后端边缘 IP，带客户端证书（mTLS）且刻意不带 `huanvae.cn` 的 SNI/Host（拦截正是按 SNI 触发的，细节见该文件顶部注释）。它只在 docker 网络内 `expose: ["8787"]`，不对宿主机发布端口。
- **`secrets/huanvae-ca.pem`、`secrets/app-client.cert.pem`、`secrets/app-client.key.pem`** 由 owner 手动放到 VPS 上（`chmod 600`），**永不提交到仓库**——这是公开仓库，私钥不能进版本控制，agent 不经手这把私钥。`docker-compose.yml` 把整个 `./secrets` 目录只读挂载进 `edge` 容器。
- **`sessions` 卷**：`SESSION_DB_PATH=/data/sessions.sqlite` 落在具名卷 `sessions`（挂载到 `app` 容器的 `/data`），随容器重建而保留，不随 `docker compose down`（不带 `-v`）丢失。

本地开发想连这条链路：`cp docker-compose.override.yml.example docker-compose.override.yml && docker compose up -d edge` 把 `edge` 发布到 `127.0.0.1:8787`，再在 `.env.development.local` 里设 `BFF_UPSTREAM_HTTP=http://127.0.0.1:8787` / `BFF_UPSTREAM_WS=ws://127.0.0.1:8787`（`vite.config.ts` 会把它们接进 `react-router dev` 的 `process.env`，见该文件注释）。

### 边缘验收（部署门禁）

`edge` 容器起来之后、正式接流量之前，必须跑一遍 `edge/probe.ts`：它对 `/api/friends` 发 40 串行 + 40 并行的未鉴权请求，判据是**全部拿到后端的 401**（连接错误、502、超时都算失败），外加一次不带 token 的 WS 握手。这是 spec 里明确要求的部署硬门禁，不是可选的烟雾测试。

`edge/probe.ts` 默认打 `http://edge:8787`——这是 docker 网络内部的服务名，在 alice 宿主机上**解析不到**（`edge` 只 `expose`、不 `publish` 端口），而 runtime 镜像里也没有 `edge/` 目录，容器里跑不了这个脚本。两种可行姿势：

**姿势一：一次性容器**（不改任何 compose 配置，探针跑在 `edge` 所在的 docker 网络内部，直接用服务名）：

```bash
docker run --rm --network <project>_default -v "$PWD/edge:/edge:ro" oven/bun:1.3.14-alpine bun run /edge/probe.ts http://edge:8787
```

`<project>` 是 compose 项目名，默认取自项目目录名——alice 上目录是 `huanvae-frontend`，所以网络名是 `huanvae-frontend_default`。不确定的话用 `docker network ls` 核对实际网络名（compose 项目名也可能被 `.env` 的 `COMPOSE_PROJECT_NAME` 或 `-p` 覆盖）。

**姿势二：发布到宿主机**（复用「BFF / edge」小节里本地开发用的同一份 override）：

```bash
cp docker-compose.override.yml.example docker-compose.override.yml
docker compose up -d edge
bun run edge/probe.ts http://127.0.0.1:8787
```

**通过标准**：输出 `失败 0 / 80`；WS 握手那行是 `WS 握手状态码 400（期望 400 missing field token）`——不带 token 时后端拒绝升级但**确实收到了请求**，证明 WS 升级也穿过了整条 mTLS 链路，不只是 REST。任何非 0 的失败数或非 400 的 WS 状态码都说明边缘链路没通，不能继续部署。

### 部署后清理边缘缓存（必做）

`https://huanvae.cn/` 的 SSR HTML 由 Cloudflare 边缘缓存 10 分钟（Cache Rule `huanvae-landing-html`，见「Cloudflare 侧配置」）。`/downloads` 按 User-Agent 决定默认平台，SSR 结果因人而异，**不在**这条规则里（2026-11-30 起回源，`DYNAMIC`）。新镜像上线后，**旧 HTML 里引用的带 hash 的 `/assets/*` chunk 在新镜像里已经不存在**——只要访客拿到的还是缓存里的旧 HTML，页面就会 404 / 白屏。源站的 `Cache-Control: no-cache`（`server/htmlCacheHeaders.ts`）是为了让浏览器每次向边缘重新确认；按 Cloudflare 文档，Cache Rule 的 Edge TTL override 会忽略源站的 no-cache，边缘照常缓存 10 分钟（上线这版服务端代码后请用下面第 3 步确认仍是 HIT），所以 purge 只能显式做。

每次 `docker compose up -d --build app` 之后按顺序执行：

```bash
# 1. 冒烟测试（容器 healthy、SSR 正常）
curl -s http://127.0.0.1:3210/healthz                       # 期望 ok
curl -s http://127.0.0.1:3210/ | grep -o '<title>[^<]*' # 期望能拿到首页 HTML

# 2. 清掉边缘缓存里的旧 HTML（默认就是 /）
scripts/purge-cf-cache.sh

# 3. 验证：第一次 MISS，之后 HIT
curl -s -o /dev/null -D - https://huanvae.cn/ | grep -i cf-cache-status
curl -s -o /dev/null -D - https://huanvae.cn/ | grep -i cf-cache-status
```

- 脚本用本机 `cf` CLI 的登录态（`cf login`，或 `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` 环境变量）调 `POST /zones/<zone>/purge_cache`，等价于面板 **Caching → Configuration → Purge by URL**；仓库里不含任何密钥。其他用法：`scripts/purge-cf-cache.sh <URL...>` 清指定 URL，`--all` 清整个 zone（大改版时才用）。
- 验证要用 **GET**（`curl -s -D - -o /dev/null`），不要用 `curl -I`：HEAD 不匹配缓存规则，永远显示 `DYNAMIC`，浏览器导航不受影响。
- 部署**早于** `Cache-Control: no-cache` 这版服务端代码的镜像时，浏览器从源站拿不到任何 Cache-Control（只有边缘 TTL 在起作用）；升级到这版之后浏览器会每次向边缘重新确认（命中边缘缓存，不回源），purge 之后新 HTML 立刻生效。

## 🔒 VPS 防火墙

由于所有流量走 Cloudflare Tunnel（`cloudflared` 主动出站建连），VPS 防火墙可以对公网完全关闭 80/443，站点仍可正常访问——这比传统反向代理暴露入站端口的方案攻击面更小。部署后应验证：关闭 80/443 入站规则，站点依然可以从公网访问。

## 📡 Cloudflare 侧配置

- **Tunnel ingress** 用 Cloudflare 面板托管（remote-managed tunnel），把域名映射到 `http://app:3000`。
- **落地页 HTML 边缘缓存（Cache Rule `huanvae-landing-html`，2026-11-29 新增，2026-11-30 去掉 /downloads）**：表达式 `http.request.uri.path eq "/" and http.request.method eq "GET" and not http.cookie contains "app-language=en-US"`；`/downloads` 的 HTML 按 UA 选默认平台、还带版本号与时间，各人不同，不能进边缘缓存，保持 `DYNAMIC`；Cache eligibility = Eligible for cache，Edge TTL = Override origin 10 分钟（Free 版实测生效，不是 2 小时下限），Browser TTL = respect origin headers。实测效果：`GET /` 第二次起 `cf-cache-status: HIT`，TTFB 从 ~1.0 s 降到 ~0.26 s；带 `app-theme` 或 `app-language=zh-CN` cookie 同样 HIT（Free 版缓存键只看 URL，不因 cookie 旁路）；带 `app-language=en-US` 的请求不匹配这条规则（`DYNAMIC`，回源用英文 SSR——应用按这个 cookie 决定 SSR 语言，见 `docs/I18N.md`；2026-11-30 加的例外）；`/healthz`、`/api/*`、`/manifest.json`、`/app/*` 仍是 `DYNAMIC`，`/sw.js` 仍是 `BYPASS`，`/assets/*` 仍是 `HIT`。**每次部署后必须 purge**，见「部署后清理边缘缓存」。
  - 标识：zone `huanvae.cn` = `04dfd9ffd63d3fd1f76b11a82957e3de`；规则 ID `86e6f048696a4f2a9ff1d4b7cce7c196`；所在 ruleset（`http_request_cache_settings` 入口）ID `e82c0ece40824e0d90e86a8db1616e4c`。
  - 回滚（二选一，都只影响缓存行为，不影响功能）：面板 **huanvae.cn → Caching → Cache Rules → huanvae-landing-html → 禁用或删除**；或 CLI 删掉这一条规则：`cf rulesets rules delete 86e6f048696a4f2a9ff1d4b7cce7c196 --zone 04dfd9ffd63d3fd1f76b11a82957e3de --ruleset-id e82c0ece40824e0d90e86a8db1616e4c`（也可用 `cf rulesets delete e82c0ece40824e0d90e86a8db1616e4c --zone 04dfd9ffd63d3fd1f76b11a82957e3de` 删掉整个入口 ruleset，目前里面只有这一条规则）。回滚后 `/` 回到 `DYNAMIC`，每次请求都回源，只是 TTFB 变长。
- **`/sw.js` 不需要额外的 CF 规则**：CF 默认按扩展名缓存 `.js`，但会尊重 origin 的 `Cache-Control: no-cache, no-store, must-revalidate`（`server/index.ts` 设置），边缘状态实测为 `BYPASS`。
- **`/assets/*` 交给 CF 边缘缓存**：`server/index.ts` 对这个路径设置 `max-age=31536000, immutable`，CF 会长期缓存，这是白拿的 CDN 收益——注意路径是 `/assets/*`（Vite 产物），不是 Next 时代的 `/_next/static/*`。
- **真实客户端 IP 在 `CF-Connecting-IP` 头**，不是 socket 远端地址（那是 `cloudflared` 容器的 IP）。

## 🩺 健康检查

```bash
curl -s http://<host>/healthz   # 期望返回 "ok"，状态码 200
```

`docker-compose.yml` 里 `app` 服务的 `healthcheck` 每 30 秒探测一次 `/healthz`；`cloudflared` 依赖它变为 `healthy` 才启动。

## 🐛 常见问题

### 1. 改了 `VITE_SENTRY_DSN` / `VITE_APP_VERSION` 之类的构建时变量，重启容器不生效

**原因**：`VITE_*` 在 `bun run build` 时被内联进 JS 产物，运行时读不到新值。

**解决**：`docker compose up -d --build` 重新构建镜像（不能只 `restart`）。反过来，`BFF_UPSTREAM_HTTP` / `BFF_UPSTREAM_WS` / `SESSION_DB_PATH` / `SESSION_COOKIE_SECURE` 这四个是纯运行时变量，改值只需要 `docker compose up -d` 重启容器，不必 `--build`。

### 2. 尾斜杠 URL（如 `/app/chat/`）跳转异常或出现循环

**原因**：`server/index.ts` 的 301 重定向只应该改写路径，绝不能带上协议/主机。origin 收到的始终是明文 HTTP（TLS 终止在 CF 边缘），一旦重定向逻辑意外拼出 `https://` 前缀，会和 CF 边缘的 TLS 终止形成无限循环。

**解决**：确认 `Location` 头只是相对路径（例如 `/app/chat`），不含 scheme/host；`tests/migration-regression.spec.ts` 里的"尾斜杠重定向"用例专门锁定这一点。

### 3. Service Worker 更新后客户端一直拿不到新版本

**原因**：`/sw.js` 被 Cloudflare 边缘缓存住了。

**解决**：`/sw.js` 不需要额外的 CF 规则——CF 会尊重 origin 的 `Cache-Control: no-cache, no-store, must-revalidate`（`server/index.ts` 设置），边缘状态实测为 `BYPASS`。验证要用 GET：`curl -s -o /dev/null -D - https://huanvae.cn/sw.js | grep -iE 'cache-control|cf-cache-status'`（HEAD 不匹配缓存规则，状态没有参考价值）。

### 4. 视频会议无法获取摄像头/麦克风权限，浏览器没有任何报错

**原因**：`Permissions-Policy` 响应头的 `camera` / `microphone` 没有允许 `self`——浏览器会静默拒绝权限请求，不会有任何报错提示。

**解决**：`curl -s -o /dev/null -D - https://huanvae.cn/ | grep -i permissions-policy`，应为 `camera=(self), microphone=(self), geolocation=()`。

### 5. API 请求失败

**原因**：BFF 环境变量配置问题，或 `edge` 出网链路故障（见「BFF / edge」小节）。

**解决**：
- 浏览器发出的请求都是同源的（打到 `app` 自己），不会有 CORS 问题——如果看到 CORS 报错，说明请求没有经过 BFF，走错了路径
- 检查 `app` 容器的 `BFF_UPSTREAM_HTTP` / `BFF_UPSTREAM_WS` 是否指向正确的 `edge` 地址
- 检查 `edge` 容器日志（`docker compose logs edge`）和 `secrets/` 下三个证书文件是否就位、权限是否正确（`600`）

### 6. 本机 `.env.development.local` 里还留着 `VITE_API_URL` / `VITE_WS_URL`

这两个变量已经退役，现在没有任何代码读取它们（所有请求同源打到 BFF），留着是惰性垃圾，删掉即可，不影响任何行为。真正会出问题的是**缺少**上面「环境变量」表里新增的四个 `BFF_*` / `SESSION_*` 变量——那种情况有清楚的报错「缺少环境变量 X」，不会静默失败。

## 📚 相关资源

- [React Router 部署文档](https://reactrouter.com/start/framework/deploying)
- [Vite 文档](https://vite.dev/)
- [Cloudflare Tunnel 文档](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
- [Docker Compose 文档](https://docs.docker.com/compose/)

## 💡 提示

- 首次 `docker compose up -d --build` 需要完整构建镜像，可能需要几分钟；后续增量构建通常更快
- 部署前建议先本地跑一遍 `bun run build && bun run start`，用 `curl -s -o /dev/null -D - http://localhost:3000/` 确认响应头、健康检查、尾斜杠重定向都符合预期
- 可以通过 `docker compose logs -f app` 查看运行日志
- `public/og.png`、`apple-touch-icon.png`、`icon-*.png` 由 `scripts/og-image/generate.sh` 生成（Chromium 栅格化 `logo.svg` + Pillow 合成），不要手改这些 PNG；改了 logo 或文案就重跑脚本

---

**更新时间**: 2026-11-30
