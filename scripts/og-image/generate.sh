#!/usr/bin/env bash
# 一键重新生成 SEO / 分享卡位图（禁止手工改 public/*.png，改这里或 compose.py 后重跑）：
#   public/logo.svg ──(headless Chromium 栅格化)──► 透明 logo 位图 ──(Pillow 合成)──► public/og.png 等图标
# 依赖：bun、python3 + Pillow、~/.cache/ms-playwright 中已安装的 Chromium（脚本不会触发下载）
# 用法：scripts/og-image/generate.sh
set -euo pipefail

cd "$(dirname "$0")/../.."

bun scripts/og-image/raster-logo.ts
python3 scripts/og-image/compose.py
