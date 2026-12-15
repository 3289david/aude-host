# 만든 멘트를 다시 글자로 받아 적어서 대본과 맞는지 본다. 사용: GEMINI_API_KEY=... python check-ars.py [이름 ...]
import base64, difflib, importlib.util, json, os, re, sys, urllib.request
here = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location("m", os.path.join(here, "make-ars.py")); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
model = os.environ.get("GEMINI_STT_MODEL", "gemini-3.5-flash-lite")
norm = lambda s: re.sub(r"[^가-힣0-9a-z]", "", s.lower())
for name in (sys.argv[1:] or m.LINES):
    a = base64.b64encode(open(os.path.join(m.WEB, name + ".mp3"), "rb").read()).decode()
    body = {"contents": [{"parts": [{"inlineData": {"mimeType": "audio/mp3", "data": a}}, {"text": "들리는 말을 한국어로 빠짐없이 그대로 받아 적어. 숫자와 외래어도 소리 나는 대로 한글로. 다른 말은 쓰지 마."}]}], "generationConfig": {"temperature": 0}}
    r = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", json.dumps(body).encode(), {"content-type": "application/json", "x-goog-api-key": os.environ["GEMINI_API_KEY"]})
    try: heard = "".join(p.get("text", "") for p in json.load(urllib.request.urlopen(r, timeout=90))["candidates"][0]["content"]["parts"]).strip()
    except Exception as e: print(name, "확인 실패", getattr(e, "read", lambda: repr(e).encode())()[:200]); continue
    s = difflib.SequenceMatcher(None, norm(m.LINES[name]), norm(heard)).ratio()
    print(f"{s:.2f} {name}" + ("" if s > .93 else f"\n     들린 말: {heard}"))
