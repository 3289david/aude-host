# 글자 넣은 홍보 이미지: 글자 없는 이미지(make-blank.py) 위에 G마켓 산스로 평범한 문장을 넣는다.
# 사용: python make-text.py <저장소 경로>   → marketing/promo-kit/img/*.png
import sys, os
from PIL import Image, ImageDraw, ImageFont
ROOT = sys.argv[1]
KIT = os.path.join(ROOT, "marketing/promo-kit")
FD = os.path.join(os.environ["LOCALAPPDATA"], "Microsoft/Windows/Fonts")
def gm(size, w="Bold"): return ImageFont.truetype(os.path.join(FD, f"GmarketSansTTF{w}.ttf"), size)
WHITE, GRAY, LAV = (255, 255, 255), (178, 180, 196), (196, 181, 253)

def make(name, lines, x, y, gap=1.25):
    im = Image.open(os.path.join(KIT, "img-blank", name)).convert("RGB")
    d = ImageDraw.Draw(im)
    for text, f, color, extra in lines:
        d.text((x, y), text, font=f, fill=color)
        y += int(f.size * gap) + extra
    im.save(os.path.join(KIT, "img", name), optimize=True)
    print("saved", name)

# 첫 달 무료 배너는 ads.html · make-ads.cjs 가 만든다
make("dev-og-1200x630.png", [
    ("봇 · 웹 · DB를", gm(58), WHITE, 0), ("한곳에서 돌립니다", gm(58), WHITE, 28),
    ("GitHub에 push하면 알아서 배포됩니다", gm(26, "Medium"), GRAY, 40),
    ("audest.kr", gm(30), LAV, 0)], 64, 190)
