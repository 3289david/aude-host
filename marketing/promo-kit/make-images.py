import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = sys.argv[1]
OUT = sys.argv[2]
IMG = os.path.join(ROOT, "apps/web/public/img")
os.makedirs(OUT, exist_ok=True)
F = "C:/Windows/Fonts/"
def font(size, bold=True): return ImageFont.truetype(F + ("malgunbd.ttf" if bold else "malgun.ttf"), size)

BG = (5, 6, 10)
PURPLE = (139, 108, 255)
LAV = (196, 181, 253)
WHITE = (255, 255, 255)
MUTED = (170, 172, 190)

def canvas(w, h, glow=(90, 60, 200), gx=0.7, gy=0.45):
    im = Image.new("RGB", (w, h), BG)
    g = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(g)
    r = int(max(w, h) * 0.45)
    cx, cy = int(w * gx), int(h * gy)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=glow)
    g = g.filter(ImageFilter.GaussianBlur(r * 0.55))
    return Image.blend(im, g, 0.55)

def art(name, height):
    a = Image.open(os.path.join(IMG, name)).convert("RGBA")
    px = a.load(); w, h = a.size
    # 배경은 위아래로 조금씩 밝기가 바뀌어서, 줄마다 양 끝 색을 기준으로 지운다
    for y in range(h):
        l = px[1, y][:3]; r_ = px[w - 2, y][:3]
        for x in range(w):
            t = x / (w - 1)
            ref = tuple(l[i] * (1 - t) + r_[i] * t for i in range(3))
            r, g, b, al = px[x, y]
            dist = abs(r - ref[0]) + abs(g - ref[1]) + abs(b - ref[2])
            if dist < 22: px[x, y] = (r, g, b, 0)
            elif dist < 55: px[x, y] = (r, g, b, int(255 * (dist - 22) / 33))
    # 가장자리는 부드럽게 사라지게
    m = Image.new("L", (w, h), 0); ImageDraw.Draw(m).ellipse([int(w*.04), int(h*.02), int(w*.96), int(h*.98)], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(w * 0.03))
    from PIL import ImageChops
    a.putalpha(ImageChops.multiply(a.getchannel("A"), m))
    s = height / h
    return a.resize((int(w * s), int(h * s)), Image.LANCZOS)

def logo(size):
    return Image.open(os.path.join(ROOT, "apps/web/public/logo-512.png")).convert("RGBA").resize((size, size), Image.LANCZOS)

def text(d, xy, s, f, fill=WHITE, anchor="la"):
    d.text(xy, s, font=f, fill=fill, anchor=anchor)

def pill(d, x, y, s, f, fg=BG, bg=WHITE, pad=(28, 14)):
    l, t, r, b = d.textbbox((0, 0), s, font=f)
    w, h = r - l + pad[0] * 2, b - t + pad[1] * 2
    d.rounded_rectangle([x, y, x + w, y + h], radius=h // 2, fill=bg)
    d.text((x + pad[0] - l, y + pad[1] - t), s, font=f, fill=fg)
    return w, h

def chips(d, x, y, items, f, gap=14):
    for s in items:
        l, t, r, b = d.textbbox((0, 0), s, font=f)
        w, h = r - l + 36, b - t + 22
        d.rounded_rectangle([x, y, x + w, y + h], radius=h // 2, outline=(90, 80, 150), width=2, fill=(20, 18, 38))
        d.text((x + 18 - l, y + 11 - t), s, font=f, fill=LAV)
        x += w + gap
    return y

def brand(im, d, x, y, size=56):
    im.paste(logo(size), (x, y), logo(size))
    text(d, (x + size + 16, y + size // 2), "Audest Hosting", font(int(size * 0.55)), anchor="lm")

def save(im, name):
    im.save(os.path.join(OUT, name), optimize=True)
    print("saved", name, im.size)

# 1) 마크 커뮤니티 썸네일 1200x630
im = canvas(1200, 630, glow=(60, 120, 70), gx=0.75)
d = ImageDraw.Draw(im)
a = art("minecraft.webp", 600); im.paste(a, (1200 - a.width + 60, 30), a)
brand(im, d, 64, 56)
text(d, (64, 170), "마크 서버 무료로 열기", font(64))
text(d, (64, 250), "친구들이랑 바로 같이", font(64), fill=(163, 230, 140))
text(d, (64, 350), "7일마다 버튼 한 번이면 계속 무료입니다", font(30, False), fill=MUTED)
chips(d, 64, 410, ["모드팩 눌러서 설치", "폰 친구도 같이", "서버 공격 기본 차단"], font(24))
pill(d, 64, 500, "audest.kr 에서 무료로 받기", font(30))
save(im, "mc-thumbnail-1200x630.png")

# 2) 디스코드 서버 홍보 배너 960x540
im = canvas(960, 540, glow=(88, 101, 242), gx=0.78)
d = ImageDraw.Draw(im)
a = art("discord-bot.webp", 470); im.paste(a, (960 - a.width + 40, 50), a)
brand(im, d, 52, 46, 48)
text(d, (52, 150), "디스코드 봇", font(60))
text(d, (52, 225), "24시간 켜 두기", font(60), fill=(165, 175, 255))
text(d, (52, 315), "한 달 500원부터 · 무료 1GB 하나", font(28, False), fill=MUTED)
chips(d, 52, 370, ["Node.js", "Python", "Bun", "Java"], font(22))
pill(d, 52, 440, "audest.kr", font(28))
save(im, "discord-banner-960x540.png")

# 3) 개발자 커뮤니티 OG 1200x630
im = canvas(1200, 630, glow=(110, 80, 230), gx=0.8)
d = ImageDraw.Draw(im)
a = art("database.webp", 460); im.paste(a, (1200 - a.width + 20, 110), a)
brand(im, d, 64, 56)
mono = ImageFont.truetype(F + "consola.ttf", 30) if os.path.exists(F + "consola.ttf") else font(30, False)
d.rounded_rectangle([64, 160, 700, 330], radius=18, fill=(14, 14, 26), outline=(60, 55, 110), width=2)
text(d, (92, 186), "$ git push origin main", mono, fill=(163, 230, 140))
text(d, (92, 228), "→ 봇 서버가 새 코드로 자동 배포", font(28, False), fill=LAV)
text(d, (92, 274), "→ 500원 / 30일 · 자동 결제 없음", font(28, False), fill=MUTED)
text(d, (64, 380), "봇 · 웹 · DB 를 한 곳에서", font(52))
text(d, (64, 455), "GitHub 자동 배포 · MySQL / PostgreSQL / Redis", font(26, False), fill=MUTED)
pill(d, 64, 520, "audest.kr", font(28))
save(im, "dev-og-1200x630.png")

# 4) 인스타 정사각 1080x1080: 무료 마크
im = canvas(1080, 1080, glow=(70, 130, 80), gx=0.5, gy=0.62)
d = ImageDraw.Draw(im)
a = art("minecraft.webp", 640); im.paste(a, ((1080 - a.width) // 2, 400), a)
brand(im, d, 72, 64, 60)
text(d, (540, 200), "친구들이랑 마크 하고 싶을 때", font(44, False), fill=MUTED, anchor="mm")
text(d, (540, 290), "서버, 공짜로 열 수 있습니다", font(76), anchor="mm")
pill(d, 540 - 230, 960, "audest.kr · 무료 마크 서버", font(34))
save(im, "insta-free-mc-1080.png")

# 5) 인스타 정사각 1080x1080: 공격 차단
im = canvas(1080, 1080, glow=(120, 60, 220), gx=0.5, gy=0.6)
d = ImageDraw.Draw(im)
a = Image.open(os.path.join(IMG, "shield/hero.webp")).convert("RGBA").resize((700, 700), Image.LANCZOS)
mask = Image.new("L", a.size, 0); ImageDraw.Draw(mask).ellipse([10, 10, 690, 690], fill=255); mask = mask.filter(ImageFilter.GaussianBlur(30))
im.paste(a, (190, 330), mask)
brand(im, d, 72, 64, 60)
text(d, (540, 200), "서버 터뜨리는 공격,", font(44, False), fill=MUTED, anchor="mm")
text(d, (540, 290), "기본으로 막습니다", font(84), anchor="mm")
text(d, (540, 1000), "Audefend · 모든 서버에 추가 요금 없이", font(32), fill=LAV, anchor="mm")
save(im, "insta-shield-1080.png")

# 6) 쇼츠 · 릴스 커버 1080x1920
im = canvas(1080, 1920, glow=(80, 70, 200), gx=0.5, gy=0.55)
d = ImageDraw.Draw(im)
a = art("minecraft.webp", 820); im.paste(a, ((1080 - a.width) // 2, 640), a)
brand(im, d, 72, 110, 70)
text(d, (540, 340), "마크 서버", font(120), anchor="mm")
text(d, (540, 490), "1분 만에 공짜로", font(120), fill=(163, 230, 140), anchor="mm")
text(d, (540, 1560), "24시간 켜짐 · 친구 10명 정도", font(46, False), fill=MUTED, anchor="mm")
pill(d, 540 - 160, 1680, "audest.kr", font(56), pad=(60, 24))
save(im, "shorts-cover-1080x1920.png")

# 7) 디스코드 프로필 · 카페 대표 이미지용 아이콘 512
im = canvas(512, 512, glow=(110, 80, 230), gx=0.5, gy=0.5)
im.paste(logo(420), (46, 46), logo(420))
save(im, "icon-512.png")
