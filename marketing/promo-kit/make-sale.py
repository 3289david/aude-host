# 크리스마스 특가 · 첫 유료 서버 반값 홍보 이미지.
# 1) 기존 홍보 이미지에 할인 띠를 붙인 *-sale.png  2) 새 할인 전용 이미지 xmas-*.png, first-server-*.png
# 사용: python make-sale.py <저장소 경로>   → marketing/promo-kit/img/
# 특가가 끝나면(12월 26일부터) *-sale, xmas-* 이미지는 쓰지 않는다. 원본 이미지는 그대로 남겨 둔다.
import sys, os, random
ROOT = sys.argv[1]
KIT = os.path.join(ROOT, "marketing/promo-kit")
OUT = os.path.join(KIT, "img")
src = open(os.path.join(KIT, "make-images.py"), encoding="utf-8").read()
exec(src.split("# 1) ")[0].replace("ROOT = sys.argv[1]\nOUT = sys.argv[2]", f"ROOT = {ROOT!r}\nOUT = {OUT!r}"))

FD = os.path.join(os.environ["LOCALAPPDATA"], "Microsoft/Windows/Fonts")
def gm(size, w="Bold"): return ImageFont.truetype(os.path.join(FD, f"GmarketSansTTF{w}.ttf"), size)
GRAY = (178, 180, 196)
RED, RED_D = (226, 60, 72), (150, 24, 40)
GOLD = (255, 214, 102)
MINT = (163, 230, 140)

def badge(d, x, y, s, f, bg=RED, fg=WHITE, pad=None, anchor="l"):
    """둥근 띠. anchor="c" 면 x 가 가운데."""
    l, t, r, b = d.textbbox((0, 0), s, font=f)
    px, py = pad or (int(f.size * 0.75), int(f.size * 0.45))
    w, h = r - l + px * 2, b - t + py * 2
    if anchor == "c": x -= w // 2
    d.rounded_rectangle([x, y, x + w, y + h], radius=h // 2, fill=bg)
    d.text((x + px - l, y + py - t), s, font=f, fill=fg)
    return w, h

def snow(im, n, seed, size=(6, 14), alpha=(60, 150), area=None, avoid=()):
    """복셀 느낌의 네모 눈송이."""
    rnd = random.Random(seed)
    w, h = im.size
    x0, y0, x1, y1 = area or (0, 0, w, h)
    layer = Image.new("RGBA", im.size, (0, 0, 0, 0))
    dl = ImageDraw.Draw(layer)
    for _ in range(n):
        s = rnd.randint(*size); x = rnd.randint(x0, x1 - s); y = rnd.randint(y0, y1 - s)
        if any(ax0 <= x <= ax1 and ay0 <= y <= ay1 for ax0, ay0, ax1, ay1 in avoid): continue
        dl.rectangle([x, y, x + s, y + s], fill=(255, 255, 255, rnd.randint(*alpha)))
    im.paste(layer, (0, 0), layer)

# ── 1) 기존 이미지에 할인 띠 붙이기 ─────────────────────────────
def with_sale(name, lines, x, y, sale, sale_size, gap=1.25, center=False, text_w=0.62):
    im = Image.open(os.path.join(KIT, "img-blank", name)).convert("RGB")
    w, h = im.size
    snow(im, int(w * h / 9000), name, area=(0, 0, w, int(h * 0.55)), alpha=(40, 110), avoid=[(0, y - 40, int(w * text_w), sale[0] + 80)])
    d = ImageDraw.Draw(im)
    for text, f, color, extra in lines:
        if center: d.text((w // 2, y), text, font=f, fill=color, anchor="ma")
        else: d.text((x, y), text, font=f, fill=color)
        y += int(f.size * gap) + extra
    if sale:
        bx, by = (w // 2, sale[0]) if center else (x, sale[0])
        badge(d, bx, by, sale[1], gm(sale_size), anchor="c" if center else "l")
    out = name.replace(".png", "-sale.png")
    im.save(os.path.join(OUT, out), optimize=True)
    print("saved", out, im.size)

with_sale("mc-thumbnail-1200x630.png", [
    ("마크 서버", gm(62), WHITE, 0), ("무료로 드립니다", gm(62), WHITE, 24),
    ("7일마다 버튼만 누르면 계속 무료입니다", gm(26, "Medium"), GRAY, 34),
    ("audest.kr", gm(30), LAV, 0)], 64, 150,
    (500, "12월 25일까지 유료 서버는 10% 할인됩니다"), 24)
with_sale("discord-banner-960x540.png", [
    ("디스코드 봇", gm(46), WHITE, 0), ("24시간 돌려 드립니다", gm(46), WHITE, 20),
    ("한 달 500원부터, 하나는 무료입니다", gm(22, "Medium"), GRAY, 30),
    ("audest.kr", gm(26), LAV, 0)], 52, 125,
    (425, "12월 25일까지 10% 할인됩니다"), 21)
with_sale("insta-free-mc-1080.png", [
    ("마크 서버", gm(70), WHITE, 0), ("무료로 드립니다", gm(70), WHITE, 26),
    ("친구 10명 정도 같이 놀 수 있습니다", gm(32, "Medium"), GRAY, 34),
    ("audest.kr", gm(34), LAV, 0)], 80, 120,
    (452, "12월 25일까지 유료 서버는 10% 할인됩니다"), 30, text_w=0.75)
with_sale("shorts-cover-1080x1920.png", [
    ("마크 서버", gm(110), WHITE, 0), ("무료로 여는 법", gm(110), WHITE, 40),
    ("audest.kr", gm(48), LAV, 0)], 90, 210,
    (620, "12월 25일까지 유료 서버는 10% 할인됩니다"), 36, text_w=1)

# ── 2) 할인 전용 새 이미지 ─────────────────────────────────────
def picture(name, height, cut=0.12):
    from PIL import ImageChops
    a = art(name, height)
    m = Image.new("L", a.size, 255); dm = ImageDraw.Draw(m); c = int(a.height * cut)
    for yy in range(c): dm.line([(0, yy), (a.width, yy)], fill=int(255 * (yy / c) ** 2))
    a.putalpha(ImageChops.multiply(a.getchannel("A"), m))
    return a

def mark(im, x, y, size):
    l = logo(size); im.paste(l, (x, y), l)

XMAS_BG = (34, 12, 22)      # 짙은 와인색
GREEN_BG = (12, 28, 20)

# 2-1) 인스타 정사각: 크리스마스 특가
im = Image.new("RGB", (1080, 1080), XMAS_BG)
snow(im, 140, "sq", avoid=[(150, 90, 930, 500), (380, 990, 700, 1060)])
a = picture("order/free.webp", 600); im.paste(a, ((1080 - a.width) // 2, 1080 - a.height - 40), a)
d = ImageDraw.Draw(im); mark(im, 54, 54, 50)
badge(d, 540, 120, "12월 25일까지", gm(30), bg=RED, anchor="c")
d.text((540, 220), "유료 서버가", font=gm(84), fill=WHITE, anchor="ma")
d.text((540, 320), "10% 할인됩니다", font=gm(84), fill=GOLD, anchor="ma")
d.text((540, 440), "쿠폰 없이 결제할 때 바로 빠집니다", font=gm(32, "Medium"), fill=GRAY, anchor="ma")
d.text((540, 1010), "audest.kr", font=gm(34), fill=LAV, anchor="ma")
im.save(os.path.join(OUT, "xmas-sale-1080.png"), optimize=True); print("saved xmas-sale-1080.png")

# 2-2) 스토리 · 쇼츠 세로: 크리스마스 특가
im = Image.new("RGB", (1080, 1920), XMAS_BG)
snow(im, 260, "story", size=(8, 18), avoid=[(60, 230, 1020, 760), (300, 1740, 780, 1860)])
a = picture("order/free.webp", 860); im.paste(a, ((1080 - a.width) // 2, 860), a)
d = ImageDraw.Draw(im); mark(im, 64, 90, 64)
badge(d, 540, 260, "12월 25일까지 크리스마스 특가", gm(40), bg=RED, anchor="c")
d.text((540, 400), "유료 서버가", font=gm(100), fill=WHITE, anchor="ma")
d.text((540, 530), "10% 할인됩니다", font=gm(100), fill=GOLD, anchor="ma")
d.text((540, 690), "처음 사는 유료 서버는 반값입니다", font=gm(44, "Medium"), fill=GRAY, anchor="ma")
badge(d, 540, 1760, "audest.kr", gm(52), bg=WHITE, fg=BG, anchor="c")
im.save(os.path.join(OUT, "xmas-story-1080x1920.png"), optimize=True); print("saved xmas-story-1080x1920.png")

# 2-3) 디스코드 공지 · 카페 썸네일 가로
for w, h, fn in [(960, 540, "xmas-discord-960x540.png"), (1200, 630, "xmas-thumb-1200x630.png")]:
    k = w / 1200
    im = Image.new("RGB", (w, h), XMAS_BG)
    snow(im, int(110 * k), fn, avoid=[(0, int(110 * k), int(700 * k), int(560 * k))])
    a = picture("order/free.webp", int(520 * k)); im.paste(a, (w - a.width - int(30 * k), (h - a.height) // 2 + int(10 * k)), a)
    d = ImageDraw.Draw(im); mark(im, int(60 * k), int(52 * k), int(50 * k))
    x = int(64 * k)
    badge(d, x, int(140 * k), "12월 25일까지 크리스마스 특가", gm(int(28 * k)), bg=RED)
    d.text((x, int(225 * k)), "유료 서버가", font=gm(int(64 * k)), fill=WHITE)
    d.text((x, int(310 * k)), "10% 할인됩니다", font=gm(int(64 * k)), fill=GOLD)
    d.text((x, int(420 * k)), "처음 사는 유료 서버는 반값입니다", font=gm(int(28 * k), "Medium"), fill=GRAY)
    d.text((x, int(500 * k)), "audest.kr", font=gm(int(32 * k)), fill=LAV)
    im.save(os.path.join(OUT, fn), optimize=True); print("saved", fn)

# 2-4) 인스타 정사각: 첫 유료 서버 반값 (기간 없음)
im = Image.new("RGB", (1080, 1080), GREEN_BG)
a = picture("order/paid.webp", 560); im.paste(a, ((1080 - a.width) // 2, 1080 - a.height - 60), a)
d = ImageDraw.Draw(im); mark(im, 54, 54, 50)
d.text((540, 150), "처음 사는 유료 서버는", font=gm(72), fill=WHITE, anchor="ma")
d.text((540, 250), "반값입니다", font=gm(96), fill=MINT, anchor="ma")
d.text((540, 390), "친구 10명 정도 노는 마크 서버가 한 달 3,000원입니다", font=gm(30, "Medium"), fill=GRAY, anchor="ma")
d.text((540, 440), "휴대폰 인증한 계정에 한 번만 적용됩니다", font=gm(26, "Light"), fill=GRAY, anchor="ma")
d.text((540, 1010), "audest.kr", font=gm(34), fill=LAV, anchor="ma")
im.save(os.path.join(OUT, "first-server-1080.png"), optimize=True); print("saved first-server-1080.png")
