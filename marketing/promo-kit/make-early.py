# 체험 기간 "미리 가입하면 1개월 무료" 홍보 이미지 early-*.png. 서버를 연 뒤에는 쓰지 않는다.
# 사용: python make-early.py <저장소 경로>   → marketing/promo-kit/img/
import sys, os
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

def picture(name, height, cut=0.12):
    from PIL import ImageChops
    a = art(name, height)
    m = Image.new("L", a.size, 255); dm = ImageDraw.Draw(m); c = int(a.height * cut)
    for yy in range(c): dm.line([(0, yy), (a.width, yy)], fill=int(255 * (yy / c) ** 2))
    a.putalpha(ImageChops.multiply(a.getchannel("A"), m))
    return a

def mark(im, x, y, size):
    l = logo(size); im.paste(l, (x, y), l)

BG_EARLY = (24, 16, 52)     # 브랜드 보라를 어둡게

# 정사각 · 세로
for w, h, fn, k, top, pic in [(1080, 1080, "early-1080.png", 1.0, 120, 540), (1080, 1920, "early-story-1080x1920.png", 1.2, 260, 860)]:
    im = Image.new("RGB", (w, h), BG_EARLY)
    a = picture("order/free.webp", pic); im.paste(a, ((w - a.width) // 2, h - a.height - int(70 * k)), a)
    d = ImageDraw.Draw(im); mark(im, 54, 54, 56)
    f = lambda n, x="Bold": gm(int(n * k), x)
    badge(d, 540, top, "지금은 가입만 받습니다", f(30), bg=PURPLE, anchor="c")
    d.text((540, top + 100 * k), "지금 가입하면", font=f(84), fill=WHITE, anchor="ma")
    d.text((540, top + 205 * k), "1개월 무료입니다", font=f(84), fill=MINT, anchor="ma")
    d.text((540, top + 330 * k), "서버가 열린 뒤 첫 유료 서버", font=f(32, "Medium"), fill=WHITE, anchor="ma")
    d.text((540, top + 378 * k), "월 6,000원 이하 · 휴대폰 인증 필요", font=f(28, "Medium"), fill=GRAY, anchor="ma")
    d.text((540, h - 70 * k), "audest.kr", font=f(36), fill=LAV, anchor="ma")
    im.save(os.path.join(OUT, fn), optimize=True); print("saved", fn)

# 가로
for w, h, fn in [(960, 540, "early-discord-960x540.png"), (1200, 630, "early-thumb-1200x630.png")]:
    k = w / 1200
    im = Image.new("RGB", (w, h), BG_EARLY)
    a = picture("order/free.webp", int(520 * k)); im.paste(a, (w - a.width - int(20 * k), (h - a.height) // 2 + int(10 * k)), a)
    d = ImageDraw.Draw(im); mark(im, int(60 * k), int(48 * k), int(54 * k))
    x = int(64 * k); f = lambda n, y="Bold": gm(int(n * k), y)
    badge(d, x, int(130 * k), "지금은 가입만 받습니다", f(28), bg=PURPLE)
    d.text((x, int(215 * k)), "지금 가입하면", font=f(64), fill=WHITE)
    d.text((x, int(297 * k)), "1개월 무료입니다", font=f(64), fill=MINT)
    d.text((x, int(395 * k)), "서버가 열린 뒤 첫 유료 서버", font=f(28, "Medium"), fill=WHITE)
    d.text((x, int(437 * k)), "월 6,000원 이하 · 휴대폰 인증 필요", font=f(25, "Medium"), fill=GRAY)
    d.text((x, int(515 * k)), "audest.kr", font=f(32), fill=LAV)
    im.save(os.path.join(OUT, fn), optimize=True); print("saved", fn)
