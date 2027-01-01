# 광고 그림만 marketing/ads 폴더에 모으고, 웹사이트 브랜드 키트(/brand)에서 받을 파일과 묶음(zip)을 만든다.
# 사용: node make-ads.cjs 다음에 python pack.py
import os, shutil, zipfile
KIT = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(KIT, "../..")
ADS = {  # 만든 이름 → 쓰는 곳을 알 수 있는 이름
    "early-1080": "audest-receipt-square-1080x1080", "early-story-1080x1920": "audest-receipt-story-1080x1920",
    "early-thumb-1200x630": "audest-receipt-wide-1200x630", "early-discord-960x540": "audest-receipt-discord-960x540",
    "insta-free-mc-1080": "audest-minecraft-square-1080x1080", "mc-thumbnail-1200x630": "audest-minecraft-wide-1200x630",
    "shorts-cover-1080x1920": "audest-minecraft-shorts-1080x1920", "discord-banner-960x540": "audest-bot-discord-960x540",
    "insta-shield-1080": "audest-protection-square-1080x1080",
}
folder, web = os.path.join(ROOT, "marketing/ads"), os.path.join(ROOT, "apps/web/public/img/brand")
for d in (folder, os.path.join(web, "ads"), os.path.join(web, "logo")): os.makedirs(d, exist_ok=True)
for src, name in ADS.items():
    for d in (folder, os.path.join(web, "ads")): shutil.copyfile(os.path.join(KIT, "img", src + ".png"), os.path.join(d, name + ".png"))
shutil.copyfile(os.path.join(ROOT, "apps/web/public/logo-512.png"), os.path.join(web, "logo/audest-icon-512.png"))
for name in ("ads", "logo"):
    with zipfile.ZipFile(os.path.join(web, f"audest-{name}.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(os.listdir(os.path.join(web, name))): z.write(os.path.join(web, name, f), f"audest-{name}/{f}")
print("ads", len(ADS), "logo", len(os.listdir(os.path.join(web, "logo"))))
