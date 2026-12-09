# 글자 없는 홍보 이미지 (글자는 직접 넣기). 흐린 빛 효과 없이 단색 바탕 + 복셀 그림 + 로고 마크만.
# 사용: python make-blank.py <저장소 경로>   → marketing/promo-kit/img-blank/*.png
import sys, os
ROOT = sys.argv[1]
OUT = os.path.join(ROOT, "marketing/promo-kit/img-blank")
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "make-images.py"), encoding="utf-8").read()
exec(src.split("# 1) ")[0].replace("ROOT = sys.argv[1]\nOUT = sys.argv[2]", f"ROOT = {ROOT!r}\nOUT = {OUT!r}"))

def flat(w, h, color):
    return Image.new("RGB", (w, h), color)

def mark(im, x, y, size):
    l = logo(size); im.paste(l, (x, y), l)

def blank(name, w, h, color, picture, pic_h, pos):
    im = flat(w, h, color)
    a = art(picture, pic_h)
    # 원본 그림 위쪽에 남는 회색 얼룩을 지운다 (위 12% 를 위로 갈수록 투명하게)
    from PIL import ImageChops
    m = Image.new("L", a.size, 255); dm = ImageDraw.Draw(m); cut = int(a.height * 0.12)
    for y in range(cut): dm.line([(0, y), (a.width, y)], fill=int(255 * (y / cut) ** 2))
    a.putalpha(ImageChops.multiply(a.getchannel("A"), m))
    if pos == "right": xy = (w - a.width - int(w * 0.04), (h - a.height) // 2)
    elif pos == "bottom": xy = ((w - a.width) // 2, h - a.height - int(h * 0.06))
    else: xy = ((w - a.width) // 2, (h - a.height) // 2)
    im.paste(a, xy, a)
    s = max(40, w // 22); mark(im, int(w * 0.05), int(w * 0.05), s)
    save(im, name)

GREEN, PURPLE, NAVY, PLUM = (14, 26, 18), (20, 16, 40), (12, 16, 34), (26, 14, 38)
blank("mc-thumbnail-1200x630.png", 1200, 630, GREEN, "minecraft.webp", 480, "right")
blank("discord-banner-960x540.png", 960, 540, NAVY, "discord-bot.webp", 360, "right")
blank("dev-og-1200x630.png", 1200, 630, PURPLE, "database.webp", 480, "right")
blank("insta-free-mc-1080.png", 1080, 1080, GREEN, "minecraft.webp", 620, "bottom")
blank("insta-shield-1080.png", 1080, 1080, PLUM, "shield/hero.webp", 620, "bottom")
blank("shorts-cover-1080x1920.png", 1080, 1920, NAVY, "minecraft.webp", 1000, "bottom")
