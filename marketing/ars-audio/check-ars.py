# 만든 멘트를 다시 글자로 받아 적어서 대본과 맞는지 본다. 사용: OPENROUTER_API_KEY=... python check-ars.py [이름 ...]
import base64, difflib, importlib.util, json, os, re, sys, urllib.request
here = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location("m", os.path.join(here, "make-ars.py")); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
model = os.environ.get("OPENROUTER_STT_MODEL", "openai/gpt-4o-mini-transcribe")
norm = lambda s: re.sub(r"[^가-힣0-9a-z]", "", s.lower())
for name in (sys.argv[1:] or m.LINES):
    a = base64.b64encode(open(os.path.join(m.WEB, name + ".mp3"), "rb").read()).decode()
    body = {"model": model, "language": "ko", "input_audio": {"data": a, "format": "mp3"}}
    r = urllib.request.Request("https://openrouter.ai/api/v1/audio/transcriptions", json.dumps(body).encode(), {"content-type": "application/json", "authorization": "Bearer " + os.environ["OPENROUTER_API_KEY"]})
    try: heard = json.load(urllib.request.urlopen(r, timeout=90))["text"].strip()
    except Exception as e: print(name, "확인 실패", getattr(e, "read", lambda: repr(e).encode())()[:200]); continue
    s = difflib.SequenceMatcher(None, norm(m.LINES[name]), norm(heard)).ratio()
    print(f"{s:.2f} {name}" + ("" if s > .93 else f"\n     들린 말: {heard}"))
