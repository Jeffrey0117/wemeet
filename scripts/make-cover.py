"""揪可樂誌封面：背景圖壓暗 + 灰底重點字（最後一行黃字）+ 論文式小標 + 右下角 logo。

用法：
  python scripts/make-cover.py <背景圖|-> <輸出.jpg> "第一行" "第二行" "最後一行" [--sub "小標"]
背景圖給 - 就用深咖啡純色底。字型：宙黑體 ZevHei TC（可調粗細，SIL OFL；58MB 不進 repo，預設讀拍吧那份，
換位置用環境變數 COVER_FONT 指定）；找不到就退回 Windows 的微軟正黑體。
"""
import argparse
import os
from PIL import Image, ImageDraw, ImageEnhance, ImageFont

W, H = 1280, 720
BOX = (38, 38, 38, 230)
YELLOW = (255, 214, 0)
WHITE = (255, 255, 255)
FONT_DIR = os.environ.get("COVER_FONT_DIR", "C:/Windows/Fonts")
BOLD = os.path.join(FONT_DIR, "msjhbd.ttc")
REGULAR = os.path.join(FONT_DIR, "msjh.ttc")
ZEVHEI = os.environ.get("COVER_FONT", os.path.expanduser("~/Desktop/code/plottr/remotion/public/fonts/ZevHeiTC-N.ttf"))


def font(size, weight=900):
    """宙黑體指定粗細；沒有就用微軟正黑體（粗細只分 700 以上用粗體）。"""
    if os.path.exists(ZEVHEI):
        f = ImageFont.truetype(ZEVHEI, size)
        f.set_variation_by_axes([weight, 100, 0])
        return f
    return ImageFont.truetype(BOLD if weight >= 700 else REGULAR, size)


LOGO = os.path.join(os.path.dirname(__file__), "..", "public", "logo.png")


def background(path):
    if path == "-":
        return Image.new("RGB", (W, H), (42, 26, 20))
    im = Image.open(path).convert("RGB")
    scale = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    x, y = (im.width - W) // 2, (im.height - H) // 2
    im = im.crop((x, y, x + W, y + H))
    im = ImageEnhance.Brightness(im).enhance(0.55)
    return ImageEnhance.Color(im).enhance(0.8)


def fit_size(draw, text, size, max_w):
    while size > 48:
        l, _, r, _ = draw.textbbox((0, 0), text, font=font(size))
        if r - l <= max_w:
            return size
        size -= 4
    return size


def boxed(draw, text, size, color, top):
    padx, pady = 34, 14
    size = fit_size(draw, text, size, W - 60 - padx * 2 - 60)
    f = font(size)
    l, t, r, b = draw.textbbox((0, 0), text, font=f)
    draw.rectangle([60, top, 60 + (r - l) + padx * 2, top + (b - t) + pady * 2], fill=BOX)
    draw.text((60 + padx - l, top + pady - t), text, font=f, fill=color)
    return top + (b - t) + pady * 2


def subtitle(draw, text, top):
    f = font(40, 700)
    l, t, r, b = draw.textbbox((0, 0), text, font=f)
    draw.rectangle([60, top + 14, 66, top + 22 + (b - t)], fill=YELLOW)
    draw.text((84 - l, top + 18 - t), text, font=f, fill=(235, 235, 235))


def badge(layer, draw):
    logo = Image.open(LOGO).convert("RGBA").resize((76, 76), Image.LANCZOS)
    f1, f2 = font(38, 900), font(22, 400)
    name, tagline = "揪可樂", "台中第一質感小聚"
    text_w = max(draw.textbbox((0, 0), name, font=f1)[2], draw.textbbox((0, 0), tagline, font=f2)[2])
    bw, bh = 24 + 76 + 16 + text_w + 26, 104
    x0, y0 = W - bw - 36, H - bh - 32
    draw.rectangle([x0, y0, x0 + bw, y0 + bh], fill=BOX)
    layer.alpha_composite(logo, (x0 + 24, y0 + 14))
    draw.text((x0 + 116, y0 + 12), name, font=f1, fill=WHITE)
    draw.text((x0 + 116, y0 + 62), tagline, font=f2, fill=(220, 220, 220))


def make(bg, out, lines, sub):
    base = background(bg).convert("RGBA")
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    top = 56
    for i, text in enumerate(lines):
        last = i == len(lines) - 1
        top = boxed(draw, text, 140 if last else 112, YELLOW if last else WHITE, top) + 20
    if sub:
        subtitle(draw, sub, top)
    badge(layer, draw)
    Image.alpha_composite(base, layer).convert("RGB").save(out, quality=88)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("bg")
    p.add_argument("out")
    p.add_argument("lines", nargs="+")
    p.add_argument("--sub", default="")
    a = p.parse_args()
    if len(a.lines) > 3:
        p.error("最多三行，不然字會太小")
    make(a.bg, a.out, a.lines, a.sub)
