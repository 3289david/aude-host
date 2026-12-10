# 사이트 링크 미리보기 이미지 (디스코드 · 카톡에 링크를 붙였을 때 뜨는 그림) 1200x630
# 사용: python make-og.py <저장소 경로>   → apps/web/public/og/*.png
import sys, os
ROOT = sys.argv[1]
OUT = os.path.join(ROOT, "apps/web/public/og")
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "make-images.py"), encoding="utf-8").read()
exec(src.split("# 1) ")[0].replace("ROOT = sys.argv[1]\nOUT = sys.argv[2]", f"ROOT = {ROOT!r}\nOUT = {OUT!r}"))

def og(name, title, accent, sub, picture, glow, accent_fill=(163, 230, 140)):
    im = canvas(1200, 630, glow=glow, gx=0.78)
    d = ImageDraw.Draw(im)
    brand(im, d, 64, 56)
    text(d, (64, 200), title, font(64))
    text(d, (64, 282), accent, font(64), fill=accent_fill)
    text(d, (64, 384), sub, font(30, False), fill=MUTED)
    pill(d, 64, 470, "audest.kr", font(32))
    a = art(picture, 430); im.paste(a, (1200 - a.width + 30, 140), a)
    save(im, name)

og("default.png", "마크 서버 · 디스코드 봇", "무료로 시작", "버튼 하나로 열고 24시간 켜 둡니다", "minecraft.webp", (60, 120, 70))
og("showcase.png", "서버 둘러보기", "같이 놀 서버 찾기", "지금 접속자 수까지 한눈에", "games.webp", (70, 60, 170))
og("reviews.png", "이용 후기", "직접 써 본 사람들", "서버를 만든 회원만 쓰는 후기", "minecraft.webp", (110, 70, 200), accent_fill=(255, 209, 102))
og("invite.png", "친구 초대하고", "둘 다 할인 쿠폰", "친구가 서버를 만들면 둘 다 받습니다", "discord-bot.webp", (140, 70, 200))
