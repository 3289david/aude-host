# 메일 위쪽 그림: 블록 세상 배경 위에 사이트의 복셀 그림을 얹는다 → apps/web/public/img/mail/*.jpg
# 메일 앱은 webp 를 못 여는 곳이 있어서 jpg 로. 실제 보이는 크기는 600x220, 선명하게 두 배로 만든다
# 실행: python marketing/promo-kit/make-mail.py
import math, os
from PIL import Image, ImageDraw, ImageFilter
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "apps", "web", "public", "img")
W, H, Q = 1200, 440, 20
TOP = (13, 10, 36)  # 메일 머리(로고 칸)와 같은 색이라 이어져 보인다
SKY = {
  "night": [(0, TOP), (.55, (34, 26, 92)), (1, (92, 66, 190))],
  "sunset": [(0, TOP), (.4, (74, 32, 92)), (.75, (206, 84, 96)), (1, (255, 176, 104))],
  "dawn": [(0, TOP), (.5, (18, 52, 96)), (1, (88, 178, 186))],
}
HILL = {"night": [(36, 29, 104), (26, 21, 80)], "sunset": [(104, 44, 92), (70, 30, 76)], "dawn": [(22, 72, 104), (16, 50, 82)]}
ARTS = {  # 이름: (그림, 하늘)
  "welcome": ("landing/start", "night"), "gift": ("order/free", "night"), "server": ("domains/server", "dawn"), "expire": ("domains/server", "sunset"),
  "crash": ("ai/confirm", "sunset"), "secure": ("domains/verify", "night"), "shield": ("domains/shield", "night"), "domain": ("domains/hero", "dawn"),
  "receipt": ("domains/buy", "night"), "mail": ("domains/mail", "dawn"), "team": ("domains/dns", "dawn"),
}
def rnd(x, y):
  v = math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return v - math.floor(v)
def mix(stops, t):
  for (a, ca), (b, cb) in zip(stops, stops[1:]):
    if t <= b: return tuple(round(ca[i] + (cb[i] - ca[i]) * (t - a) / (b - a)) for i in range(3))
  return stops[-1][1]
def shade(c, f): return tuple(max(0, min(255, round(v * f))) for v in c)
def cut(name):
  """배경이 회색인 그림은 가장자리부터 배경과 비슷한 곳을 지운다"""
  a = Image.open(os.path.join(ROOT, name + ".webp")).convert("RGBA")
  if a.getpixel((2, 2))[3] > 200:
    small = a.convert("RGB").resize((a.width // 2, a.height // 2)).filter(ImageFilter.GaussianBlur(1))
    m = small.copy(); mark = (255, 0, 255)
    w, h = m.size
    for p in [(x, y) for x in range(0, w, 16) for y in (0, h - 1)] + [(x, y) for y in range(0, h, 16) for x in (0, w - 1)]:
      if m.getpixel(p) != mark: ImageDraw.floodfill(m, p, mark, thresh=34)
    px = m.load(); mask = Image.new("L", (w, h), 255); mp = mask.load(); sp = small.load()
    for y in range(h):
      for x in range(w):
        r, g, b = sp[x, y]
        # 바닥 그림자: 색이 거의 없고 어두운 곳
        if px[x, y] == mark or (max(r, g, b) < 62 and max(r, g, b) - min(r, g, b) < 16 and y > h * .5 and not name.startswith("landing")): mp[x, y] = 0
    mask = mask.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1)).resize(a.size, Image.LANCZOS)
    a.putalpha(mask)
  box = a.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
  return a.crop(box)
def scene(sky):
  im = Image.new("RGB", (W, H)); d = ImageDraw.Draw(im)
  for j in range(0, H, Q):
    for i in range(0, W, Q): d.rectangle([i, j, i + Q, j + Q], fill=shade(mix(SKY[sky], min(1, j / (H * .82))), 1 if j < 60 else .97 + rnd(i, j) * .06))
  for i in range(46):
    x, y, s = rnd(i, 1) * W, 40 + rnd(i, 2) * H * .5, 6 if rnd(i, 3) < .2 else 3
    d.rectangle([x, y, x + s, y + s], fill=shade((255, 250, 235), .5 + rnd(i, 4) * .5))
  # 네모난 달 · 해
  cx, cy, r = 980, 130, 3
  for i in range(-r, r + 1):
    for j in range(-r, r + 1):
      if i * i + j * j <= r * r + 1: d.rectangle([cx + i * 16, cy + j * 16, cx + i * 16 + 16, cy + j * 16 + 16], fill=shade((255, 224, 150) if sky != "dawn" else (255, 244, 214), .94 + rnd(i, j) * .1))
  # 구름
  for bx, by in ((150, 110), (300, 190), (1010, 230)):
    for i in range(6):
      for j in range(2):
        if j or 0 < i < 4: d.rectangle([bx + i * Q, by + j * Q, bx + i * Q + Q, by + j * Q + Q], fill=tuple(round(a * .8 + 255 * .2) for a in mix(SKY[sky], by / H)))
  g = H - 60
  for c, base, amp, k in zip(HILL[sky], (90, 50), (50, 36), (0, 2.4)):
    for x in range(0, W, 40):
      h = round((base + amp * math.sin(x / 130 + k)) / 20) * 20
      d.rectangle([x, g - h, x + 40, g], fill=c)
  for x in range(0, W, Q):
    for j, y in enumerate(range(g, H, Q)): d.rectangle([x, y, x + Q, y + Q], fill=shade((94, 168, 60) if j == 0 else (104, 72, 46), (.92 + rnd(x, y) * .16) * (1 if j < 2 else .85)))
  return im
if __name__ == "__main__":
  os.makedirs(os.path.join(ROOT, "mail"), exist_ok=True)
  for name, (src, sky) in ARTS.items():
    im = scene(sky).convert("RGBA"); a = cut(src); k = min(380 / a.height, 520 / a.width); a = a.resize((round(a.width * k), round(a.height * k)), Image.LANCZOS)
    x, y = (W - a.width) // 2, (H - a.height) // 2 + 8
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0)); glow.paste((255, 255, 255, 70), (x, y), a.getchannel("A").point(lambda v: v // 4)); im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(36)))
    im.alpha_composite(a, (x, y)); out = os.path.join(ROOT, "mail", name + ".jpg"); im.convert("RGB").save(out, quality=84, optimize=True); print(name, os.path.getsize(out) // 1024, "KB")
