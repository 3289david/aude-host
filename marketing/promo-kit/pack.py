# 광고 그림만 marketing/ads 폴더에 테마별로 모으고, 웹사이트 브랜드 키트(/brand)에서 받을 파일과 묶음(zip)을 만든다.
# 사용: node make-ads.cjs 다음에 python pack.py
import os, shutil, zipfile
KIT = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(KIT, "../..")
THEMES = {"chat": "대화", "receipt": "영수증", "night": "밤하늘", "compare": "비교", "block": "블록", "ai": "AI", "more": "봇 · 공격 차단"}
SIZES = {"square": "1080x1080", "wide": "1200x630", "discord": "960x540", "story": "1080x1920"}
OLD = {  # 먼저 만든 그림은 홍보 키트에서 쓰던 이름 그대로다
    "receipt-square": "early-1080", "receipt-story": "early-story-1080x1920", "receipt-wide": "early-thumb-1200x630", "receipt-discord": "early-discord-960x540",
    "chat-square": "insta-free-mc-1080", "chat-wide": "mc-thumbnail-1200x630", "chat-story": "shorts-cover-1080x1920",
    "bot-discord": "discord-banner-960x540", "protection-square": "insta-shield-1080",
}
folder, web = os.path.join(ROOT, "marketing/ads"), os.path.join(ROOT, "apps/web/public/img/brand")
os.makedirs(os.path.join(web, "ads"), exist_ok=True)
files = []  # (테마, 이름, 원본)
for t in THEMES:
    for n in (["bot-discord", "protection-square"] if t == "more" else [f"{t}-{s}" for s in SIZES]):
        files.append((t, f"audest-{n}-{SIZES[n.split('-')[1]]}.png", os.path.join(KIT, "img", OLD.get(n, n) + ".png")))
for t, name, src in files:
    d = os.path.join(folder, THEMES[t]); os.makedirs(d, exist_ok=True)
    shutil.copyfile(src, os.path.join(d, name)); shutil.copyfile(src, os.path.join(web, "ads", name))
shutil.copyfile(os.path.join(ROOT, "apps/web/public/logo-512.png"), os.path.join(web, "logo/audest-icon-512.png"))
with zipfile.ZipFile(os.path.join(web, "audest-ads.zip"), "w", zipfile.ZIP_DEFLATED) as z:
    for t, name, src in files: z.write(src, f"audest-ads/{t}/{name}")
with zipfile.ZipFile(os.path.join(web, "audest-logo.zip"), "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(os.listdir(os.path.join(web, "logo"))): z.write(os.path.join(web, "logo", f), f"audest-logo/{f}")
print("ads", len(files))
