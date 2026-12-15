# 대표번호 음원 만들기: 연결음(직접 작곡 · 합성) + 안내 멘트(Gemini 한국어 음성).
# 사용: GEMINI_API_KEY=... python make-ars.py [이름 ...]      (이름을 적으면 그것만 다시 만든다. 키는 저장소에 넣지 않는다)
# 결과: apps/web/public/audio/ars/*.mp3  (웹훅 ARS 가 재생)   ·   wav-8k/*.wav (070 서비스에 직접 올리는 8kHz 모노 파일)
import base64, json, os, subprocess, sys, time, urllib.request, urllib.error
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "../../apps/web/public/audio/ars")
WAV = os.path.join(HERE, "wav-8k")
SR = 24000
MODEL = os.environ.get("GEMINI_TTS_MODEL", "gemini-3.8-flash-tts")
VOICE = os.environ.get("GEMINI_TTS_VOICE", "Kore")

LINES = {
    "greeting": "안녕하세요, 오데스트입니다.",
    "ai-intro": "저는 에이아이 상담원이에요. 말씀하신 내용은 글자로 바뀌어 에이아이가 답해 드려요. 궁금한 점을 편하게 말씀해 주세요. 버튼으로 안내를 들으시려면 별표를 눌러 주세요.",
    "menu": "서비스 안내는 1번, 결제와 환불은 2번, 장애와 공지는 3번, 문자로 서버를 관리하는 방법은 4번, 메시지를 남기시려면 5번, 에이아이 상담은 7번, 문자로 상담을 이어 가시려면 8번, 다시 들으시려면 9번을 눌러 주세요.",
    "wait": "네, 잠시만요. 확인하고 있어요.",
    "more": "더 궁금한 점이 있으면 말씀해 주세요. 없으시면 그냥 끊으셔도 돼요.",
    "not-heard": "잘 듣지 못했어요. 한 번 더 말씀해 주세요.",
    "ai-down": "지금은 에이아이 상담이 어려워요. 버튼으로 안내해 드릴게요.",
    "service": "오데스트는 마인크래프트 서버, 디스코드 봇, 웹사이트, 데이터베이스를 스물네 시간 켜 두는 서버 호스팅이에요. 마인크래프트 서버 하나는 무료로 열 수 있고, 유료 서버는 한 달 오백 원부터예요. 도메인 관리와 서버 공격을 막는 일도 함께 해요.",
    "billing": "결제는 카드, 무통장 입금, 포인트로 할 수 있어요. 결제 내역과 거래명세서는 대시보드의 계정 화면, 결제 탭에서 볼 수 있어요. 환불과 결제 문의는 대시보드의 고객지원 채팅으로 남겨 주세요.",
    "no-notice": "지금 알려진 서비스 장애나 공지는 없어요. 서버별 상태는 대시보드에서 볼 수 있어요.",
    "sms-control": "이 번호로 문자를 보내서 서버를 켜고 끌 수 있어요. 먼저 대시보드의 계정 화면, 문자 관리 탭에서 휴대폰 번호와 비밀번호 여섯 자리를 등록해 주세요. 그다음 이 번호로 도움말이라고 문자를 보내면 사용법을 답장으로 알려 드려요.",
    "sms-consult": "이 번호로 궁금한 점을 문자로 보내 주세요. 에이아이 상담원이 바로 답장해 드려요.",
    "record": "삐 소리가 나면 일 분 안에 메시지를 남겨 주세요. 남기신 메시지는 녹음돼요. 다 남기셨으면 우물 정 버튼을 눌러 주세요.",
    "recorded": "메시지를 잘 받았어요. 확인한 뒤 연락드릴게요. 고맙습니다.",
    "not-recorded": "녹음이 되지 않았어요. 다시 걸어 주세요.",
    "back": "처음 메뉴는 9번, 에이아이 상담은 7번을 눌러 주세요. 끝내려면 그냥 끊으셔도 돼요.",
    "wrong": "없는 번호예요.",
    "bye": "전화 주셔서 고맙습니다. 좋은 하루 보내세요.",
}

# ── 멜로디: 마림바 · 종소리를 합성한다 (다른 곡을 가져오지 않은 새 가락) ──
def hz(n): return 440 * 2 ** ((n - 69) / 12)
def mallet(n, sec, vol):
    t = np.arange(int(SR * sec)) / SR; f = hz(n)
    x = np.sin(2*np.pi*f*t) * np.exp(-3.2*t) + .28*np.sin(2*np.pi*3.93*f*t) * np.exp(-13*t) + .16*np.sin(2*np.pi*2*f*t) * np.exp(-5*t)
    return vol * x * np.minimum(1, t / .004)
def pad(notes, sec, vol):
    t = np.arange(int(SR * sec)) / SR
    x = sum(np.sin(2*np.pi*hz(n)*t) + .4*np.sin(2*np.pi*hz(n)*1.003*t) for n in notes) / len(notes)
    return vol * x * np.sin(np.pi * np.minimum(1, t / sec)) ** .6
def put(buf, at, x):
    i = int(at * SR); n = min(len(x), len(buf) - i)
    if n > 0: buf[i:i+n] += x[:n]
def finish(b, peak=.6): return b / max(1e-9, np.max(np.abs(b))) * peak

BEAT = 60 / 104
CHORDS = [[53, 57, 60, 64], [55, 59, 62, 64], [52, 55, 59, 62], [57, 60, 64, 67]]
TUNE = [(0,76),(.5,79),(1.5,77),(2,72),(3,74), (4,74),(4.5,79),(5.5,83),(6.5,81),(7,79), (8,79),(8.5,76),(9.5,74),(10.5,71),(11,74), (12,72),(12.5,76),(13.5,81),(14.5,79),(15,76)]
def ring(bars):
    """연결음: 끝과 처음이 이어지게 (반복 재생용)"""
    total = bars * 4 * BEAT; b = np.zeros(int(SR * (total + 2)))
    for bar in range(bars):
        c = CHORDS[bar % 4]; put(b, bar*4*BEAT, pad(c, 4*BEAT, .20)); put(b, bar*4*BEAT, mallet(c[0]-12+12, 1.4, .30))
        for i, n in enumerate([c[1], c[2], c[3], c[2]]): put(b, (bar*4+i+.5)*BEAT, mallet(n+12, .8, .13))
    for rep in range(bars // 4):
        for at, n in TUNE: put(b, (rep*16 + at)*BEAT, mallet(n + (12 if rep % 2 and at > 8 else 0), 1.5, .42))
    n = int(SR * total); b[:len(b)-n] += b[n:]
    return finish(b[:n])
def chime():
    b = np.zeros(int(SR * 1.9))
    for i, n in enumerate([72, 76, 79, 84]): put(b, i*.14, mallet(n, 1.4, .5))
    return finish(b, .5)
def hold():
    total = 8 * BEAT; b = np.zeros(int(SR * total))
    for i, n in enumerate([72, 76, 79, 76, 74, 77, 81, 77]): put(b, i*BEAT, mallet(n, .9, .3))
    return finish(b, .35)

# ── 음성 ──
def tts(text):
    key = os.environ["GEMINI_API_KEY"]
    body = {"contents": [{"parts": [{"text": text}]}], "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": VOICE}}}}}
    for i in range(6):
        try:
            r = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent", json.dumps(body).encode(), {"content-type": "application/json", "x-goog-api-key": key})
            d = json.load(urllib.request.urlopen(r, timeout=90))
            p = d["candidates"][0]["content"]["parts"][0]["inlineData"]
            raw = base64.b64decode(p["data"])
            # 모델에 따라 WAV 파일이나 24kHz 원본(PCM)으로 온다
            src = ["-i", "-"] if raw[:4] == b"RIFF" else ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "-"]
            pcm = subprocess.run(["ffmpeg", "-v", "error", *src, "-f", "s16le", "-ar", str(SR), "-ac", "1", "-"], input=raw, capture_output=True, check=True).stdout
            return np.frombuffer(pcm, "<i2").astype(float) / 32768
        except (urllib.error.HTTPError, KeyError, TimeoutError) as e:
            msg = e.read().decode()[:300] if isinstance(e, urllib.error.HTTPError) else repr(e)
            print("  다시:", msg.replace("\n", " ")); time.sleep(8 * (i + 1))
    raise SystemExit("음성을 만들지 못했어요")
def trim(x):
    on = np.where(np.abs(x) > .012)[0]
    return np.concatenate([np.zeros(int(SR*.12)), x[max(0, on[0]-600):on[-1]+2400], np.zeros(int(SR*.18))])

def save(name, x):
    raw = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    src = ["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-"]
    subprocess.run(src + ["-b:a", "64k", os.path.join(WEB, name + ".mp3")], input=raw, check=True)
    # 전화는 300~3400Hz 만 들린다: 저음을 정리하고 8kHz 로
    subprocess.run(src + ["-af", "highpass=f=150,lowpass=f=3600", "-ar", "8000", "-c:a", "pcm_s16le", os.path.join(WAV, name + ".wav")], input=raw, check=True)
    print("saved", name, f"{len(x)/SR:.1f}s")

if __name__ == "__main__":
    os.makedirs(WEB, exist_ok=True); os.makedirs(WAV, exist_ok=True)
    only = set(sys.argv[1:]); want = lambda n: not only or n in only
    if want("ring"): save("ring", ring(8))
    if want("hold"): save("hold", hold())
    for name, text in LINES.items():
        if not want(name): continue
        v = finish(trim(tts(text)), .85)
        if name == "greeting": v = np.concatenate([chime(), v])
        save(name, v)
