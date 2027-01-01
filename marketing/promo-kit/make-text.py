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

# 체험 기간(가입만 되고 서버는 아직)의 글자. 서버를 연 뒤에는 다시 바꾼다
# 가로 이미지: 왼쪽 빈 곳에
make("mc-thumbnail-1200x630.png", [
    ("마크 서버를", gm(60), WHITE, 0), ("준비하고 있습니다", gm(60), WHITE, 28),
    ("지금 가입하면 열린 뒤 1개월 무료입니다", gm(26, "Medium"), GRAY, 40),
    ("audest.kr", gm(30), LAV, 0)], 64, 190)
make("discord-banner-960x540.png", [
    ("디스코드 봇 서버를", gm(44), WHITE, 0), ("준비하고 있습니다", gm(44), WHITE, 22),
    ("지금 가입하면 열린 뒤 1개월 무료입니다", gm(21, "Medium"), GRAY, 34),
    ("audest.kr", gm(26), LAV, 0)], 52, 160)
make("dev-og-1200x630.png", [
    ("봇 · 웹 · DB를", gm(58), WHITE, 0), ("한곳에서 돌립니다", gm(58), WHITE, 28),
    ("GitHub에 push하면 알아서 배포됩니다", gm(26, "Medium"), GRAY, 40),
    ("audest.kr", gm(30), LAV, 0)], 64, 190)
# 정사각 · 세로: 위쪽 빈 곳에
make("insta-free-mc-1080.png", [
    ("마크 서버를", gm(70), WHITE, 0), ("준비하고 있습니다", gm(70), WHITE, 26),
    ("지금 가입하면 열린 뒤 1개월 무료입니다", gm(32, "Medium"), GRAY, 34),
    ("audest.kr", gm(34), LAV, 0)], 80, 170)
make("insta-shield-1080.png", [
    ("서버 공격은", gm(70), WHITE, 0), ("저희가 막아 드립니다", gm(70), WHITE, 26),
    ("이걸로 돈을 더 받지는 않습니다", gm(32, "Medium"), GRAY, 34),
    ("audest.kr", gm(34), LAV, 0)], 80, 170)
make("shorts-cover-1080x1920.png", [
    ("마크 서버를", gm(104), WHITE, 0), ("1개월 무료로", gm(104), WHITE, 0), ("쓰는 방법", gm(104), WHITE, 40),
    ("지금은 가입만 받습니다", gm(44, "Medium"), GRAY, 30),
    ("audest.kr", gm(48), LAV, 0)], 90, 210)
