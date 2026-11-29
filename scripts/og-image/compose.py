#!/usr/bin/env python3
"""生成 SEO / 分享卡用到的位图资源（全部可复现，禁止手工改图）。

输出（均写入 public/）：
  og.png                  1200x630  分享卡（og:image / twitter:image），微信、X、Discord、Telegram 不渲染 SVG
  apple-touch-icon.png     180x180  iOS 主屏图标（iOS 忽略 SVG，且会把透明像素合成成黑色 → 满铺 #4285f4）
  icon-192.png / icon-512.png     manifest 的 "any" 图标（透明背景，与 logo.svg 一致）
  icon-maskable-512.png           manifest 的 "maskable" 图标（满铺 + 留出 20% 安全区）

logo 位图由同目录 raster-logo.ts 用 headless Chromium 栅格化（Pillow 不会渲染 SVG），
默认读取 node_modules/.cache/og-image/logo-512.png。

用法：python3 scripts/og-image/compose.py [logo-512.png]
依赖：Pillow（python3 -c "import PIL"）
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"
LOGO_PNG = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "node_modules/.cache/og-image/logo-512.png"

# 站点配色：落地页深色主题为 slate-950 背景 + sky 系高光，品牌色 #4285f4
SLATE_950 = (2, 6, 23)
SLATE_900 = (15, 23, 42)
SLATE_800 = (30, 41, 59)
SLATE_700 = (51, 65, 85)
SLATE_500 = (100, 116, 139)
SLATE_400 = (148, 163, 184)
SLATE_200 = (226, 232, 240)
SLATE_50 = (248, 250, 252)
SKY_800 = (7, 89, 133)
SKY_600 = (2, 132, 199)
SKY_500 = (14, 165, 233)
SKY_400 = (56, 189, 248)
BRAND = (66, 133, 244)
BRAND_LIGHT = (207, 224, 251)

FONT_CJK_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"  # index=2 → Noto Sans CJK SC
FONT_CJK_REGULAR = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_CJK_INDEX = 2
FONT_LATIN_BOLD = "/usr/share/fonts/truetype/lato/Lato-Bold.ttf"


def font(path: str, size: int, index: int = 0) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size, index=index)


def cjk(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return font(FONT_CJK_BOLD if bold else FONT_CJK_REGULAR, size, FONT_CJK_INDEX)


def latin(size: int) -> ImageFont.FreeTypeFont:
    return font(FONT_LATIN_BOLD, size)


def glow(size: tuple[int, int], center: tuple[int, int], radius: int, color: tuple[int, int, int], peak: float) -> Image.Image:
    """返回一张与画布同尺寸、只含柔和径向光晕的 RGBA 图层（模拟落地页 hero 的 sky 光斑）。"""
    # Pillow 自带 256x256 径向渐变（中心 0 → 边缘 255），反转后按半径放大再用曲线压掉硬边
    grad = ImageOps.invert(Image.radial_gradient("L")).resize((radius * 2, radius * 2), Image.LANCZOS)
    # 二次曲线衰减：中心最亮，边缘平滑归零
    grad = grad.point(lambda v: int(round(255 * (v / 255) ** 2.2 * peak)))
    layer = Image.new("RGBA", size, (*color, 0))
    glow_img = Image.new("RGBA", (radius * 2, radius * 2), (*color, 255))
    layer.paste(glow_img, (center[0] - radius, center[1] - radius), grad)
    return layer


def text_size(fnt: ImageFont.FreeTypeFont, text: str) -> tuple[int, int]:
    left, top, right, bottom = fnt.getbbox(text, anchor="ls")
    return right - left, bottom - top


def draw_tracked(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str, fnt: ImageFont.FreeTypeFont, fill, tracking: int, anchor_left=True) -> int:
    """带字距的文本（用于小号全大写标签），返回绘制后的右边界 x。"""
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill, anchor="ls")
        x += fnt.getlength(ch) + tracking
    return x - tracking


def pill(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str, fnt: ImageFont.FreeTypeFont, fill, text_fill, outline, pad_x: int = 18, height: int | None = None) -> tuple[int, int, int, int]:
    """圆角胶囊标签，xy 为左上角，返回矩形坐标。"""
    w, h = text_size(fnt, text)
    height = height or h + pad_x * 2
    box = (xy[0], xy[1], xy[0] + w + pad_x * 2, xy[1] + height)
    draw.rounded_rectangle(box, radius=height // 2, fill=fill, outline=outline, width=2)
    draw.text((xy[0] + pad_x, xy[1] + (height - h) // 2 + h), text, font=fnt, fill=text_fill, anchor="ls")
    return box


def bar(draw: ImageDraw.ImageDraw, xy: tuple[int, int, int, int], fill) -> None:
    """骨架文本条（聊天气泡里的“文字”）。"""
    x0, y0, x1, y1 = xy
    draw.rounded_rectangle((x0, y0, x1, y1), radius=(y1 - y0) // 2, fill=fill)


def compose_og(logo: Image.Image) -> Image.Image:
    W, H = 1200, 630
    canvas = Image.new("RGBA", (W, H), (*SLATE_950, 255))
    # 光晕：顶部 sky 光斑（呼应落地页 hero）+ 分享卡右侧品牌蓝底光
    canvas = Image.alpha_composite(canvas, glow((W, H), (560, 40), 640, SKY_500, 0.22))
    canvas = Image.alpha_composite(canvas, glow((W, H), (912, 300), 360, BRAND, 0.30))
    draw = ImageDraw.Draw(canvas)

    # ── 左栏：品牌区 ─────────────────────────────────────────────
    pill(draw, (96, 60), "全能协作平台", cjk(22), fill=(*SLATE_900, 200), text_fill=SKY_400, outline=SKY_800, pad_x=20, height=44)

    logo_size = 150
    canvas.alpha_composite(logo.resize((logo_size, logo_size), Image.LANCZOS), (96, 128))

    # 字标 88px：再大就会撞到右侧卡片（卡左边界 x=720）
    word = "Huanvae Chat"
    f_word = latin(88)
    draw.text((94, 372), word, font=f_word, fill=SLATE_50, anchor="ls")

    f_tag = cjk(36)
    draw.text((96, 432), "AI 聊天 · 群聊协作 · 视频会议", font=f_tag, fill=SLATE_200, anchor="ls")

    f_desc = cjk(24)
    draw.text((96, 478), "面向团队与个人的智能通讯平台", font=f_desc, fill=SLATE_400, anchor="ls")

    draw.ellipse((96, 568, 104, 576), fill=SKY_500)
    draw.text((116, 578), "huanvae.cn", font=latin(24), fill=SLATE_400, anchor="ls")

    # ── 右栏：聊天窗口示意卡 ─────────────────────────────────────
    card = (720, 96, 1104, 534)
    draw.rounded_rectangle(card, radius=28, fill=(*SLATE_900, 235), outline=SLATE_800, width=2)
    # 标题栏
    canvas.alpha_composite(logo.resize((40, 40), Image.LANCZOS), (752, 124))
    draw.text((806, 150), "Huanvae Chat", font=latin(20), fill=SLATE_200, anchor="ls")
    draw.ellipse((806, 160, 814, 168), fill=(34, 197, 94))
    draw.text((822, 169), "AI 助手在线", font=cjk(14), fill=SLATE_400, anchor="ls")
    draw.line((720, 190, 1104, 190), fill=SLATE_800, width=2)

    # 对方消息（灰色气泡 + 骨架文字）
    draw.rounded_rectangle((752, 214, 984, 278), radius=18, fill=SLATE_800)
    bar(draw, (776, 232, 940, 240), SLATE_500)
    bar(draw, (776, 252, 884, 260), SLATE_500)

    # 自己的消息（品牌蓝气泡）
    draw.rounded_rectangle((816, 300, 1072, 372), radius=18, fill=BRAND)
    bar(draw, (840, 318, 1044, 326), BRAND_LIGHT)
    bar(draw, (840, 338, 1044, 346), BRAND_LIGHT)
    bar(draw, (840, 358, 976, 366), BRAND_LIGHT)

    # AI 回复（带 AI 小标签）
    draw.rounded_rectangle((752, 394, 1012, 500), radius=18, fill=SLATE_800)
    pill(draw, (770, 408), "AI", latin(12), fill=SKY_600, text_fill=SLATE_50, outline=SKY_600, pad_x=10, height=22)
    bar(draw, (776, 444, 984, 452), SLATE_500)
    bar(draw, (776, 464, 940, 472), SLATE_500)

    return canvas.convert("RGB")


def square_icon(logo: Image.Image, size: int, background: tuple[int, int, int] | None, logo_ratio: float) -> Image.Image:
    """生成正方形图标；background 为 None 时保留透明，否则满铺并把 logo 缩到 logo_ratio。"""
    canvas = Image.new("RGBA", (size, size), (*(background or (0, 0, 0)), 255 if background else 0))
    inner = int(round(size * logo_ratio))
    canvas.alpha_composite(logo.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2, (size - inner) // 2))
    return canvas


def main() -> None:
    logo = Image.open(LOGO_PNG).convert("RGBA")
    if logo.size != (512, 512):
        raise SystemExit(f"logo 位图尺寸异常: {logo.size}，应为 (512, 512)，请先运行 bun scripts/og-image/raster-logo.ts")

    outputs: dict[str, Image.Image] = {
        "og.png": compose_og(logo),
        # iOS 会把透明像素合成成黑色，所以必须满铺；logo 外圈与底色同为 #4285f4，自然融合
        "apple-touch-icon.png": square_icon(logo, 180, BRAND, 0.84),
        "icon-192.png": square_icon(logo, 192, None, 1.0),
        "icon-512.png": square_icon(logo, 512, None, 1.0),
        # maskable：系统会裁切成各种形状，保留 20% 安全区
        "icon-maskable-512.png": square_icon(logo, 512, BRAND, 0.80),
    }
    for name, img in outputs.items():
        target = PUBLIC / name
        img.save(target, "PNG", optimize=True)
        print(f"{name:24s} {img.size[0]}x{img.size[1]} {img.mode:5s} {target.stat().st_size / 1024:6.1f} KB")


if __name__ == "__main__":
    main()
