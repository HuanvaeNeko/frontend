#!/usr/bin/env bash
# 部署后清理 Cloudflare 边缘缓存里的 SSR 落地页 HTML。
#
# 为什么要 purge：Cloudflare Cache Rule `huanvae-landing-html`（zone huanvae.cn）把
# https://huanvae.cn/ 与 https://huanvae.cn/downloads 的 HTML 在边缘缓存 10 分钟（Edge TTL，
# 由规则覆盖源站头）。新镜像上线后，旧 HTML 里引用的带 hash 的 /assets/* chunk 在新镜像里
# 已经不存在——只要用户拿到的是缓存里的旧 HTML，就会 404 / 白屏。所以每次
# `docker compose up -d --build app` 并通过冒烟测试之后，必须立刻 purge 这两个 URL
# （流程见 docs/DEPLOY.md 的「部署后清理边缘缓存」）。
#
# 用法：
#   scripts/purge-cf-cache.sh                                   # 默认：/ 与 /downloads
#   scripts/purge-cf-cache.sh https://huanvae.cn/downloads      # 任意 URL 列表
#   scripts/purge-cf-cache.sh --all                             # 整个 zone（purge_everything，慎用）
#
# 凭证：只来自 cf CLI 自己的登录态（cf login）或 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID
# 环境变量，本脚本不保存任何密钥。zone ID 不是密钥，只是资源标识。
# 依赖：cf CLI（https://github.com/cloudflare/cf-cli）、curl、jq；网络走 http(s)_proxy 环境变量（如有）。
set -euo pipefail

ZONE_ID="${CLOUDFLARE_ZONE_ID:-04dfd9ffd63d3fd1f76b11a82957e3de}" # zone huanvae.cn
SITE_URL="${SITE_URL:-https://huanvae.cn}"
TIMEOUT_SECS="${CF_PURGE_TIMEOUT:-30}"
CF_BIN="${CF_CLI:-cf}"

for bin in "$CF_BIN" curl jq; do
  command -v "$bin" >/dev/null 2>&1 || { echo "缺少依赖：$bin" >&2; exit 1; }
done

urls=()
body=''
if [[ "${1:-}" == "--all" ]]; then
  body='{"purge_everything":true}'
elif [[ $# -gt 0 ]]; then
  for u in "$@"; do urls+=("$u"); done
else
  urls=("${SITE_URL}/" "${SITE_URL}/downloads")
fi
if [[ -z "$body" ]]; then
  body=$(jq -cn --args '{files: $ARGS.positional}' "${urls[@]}")
fi

echo ">> purge Cloudflare 缓存（zone ${ZONE_ID}）：${body}"
# --force 跳过 CLI 的交互确认；timeout 防止网络卡死时脚本挂住
timeout "$TIMEOUT_SECS" "$CF_BIN" cache purge --zone "$ZONE_ID" --body "$body" --force

# CF 文档：返回 success:true 只代表请求已受理，不代表对象已清除。所以再用 GET 验证一次：
# 被清掉的 URL 第一次请求应是 cf-cache-status: MISS（若本来就是 MISS/过期则结果相同）。
if [[ ${#urls[@]} -gt 0 ]]; then
  echo ">> 验证（期望 cf-cache-status: MISS）："
  for u in "${urls[@]}"; do
    status=$(timeout "$TIMEOUT_SECS" curl -sS -o /dev/null -D - "$u" | tr -d '\r' \
      | awk '$1 ~ /^[Hh][Tt][Tt][Pp]\// {code=$2} tolower($1)=="cf-cache-status:" {cs=$2} END {print code, cs}')
    echo "   ${u} -> ${status:-无响应}"
  done
fi
