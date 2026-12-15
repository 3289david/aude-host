# 대표번호(070-5237-0764): AI 전화 상담 · AI 문자 상담 · 문자로 서버 관리

- **전화**: AI 상담원이 받아요. 손님이 말하면 글자로 바꿔 AI 가 답하고, 답을 음성으로 읽어 줘요. 별표(*)를 누르면 버튼 안내로 가요.
- **문자**: 궁금한 점을 보내면 AI 가 답장해요. 전화에서 하던 얘기를 30분 안에 같은 번호로 이어 갈 수 있어요.
- **서버 관리**: 비밀번호를 등록한 손님은 문자로 서버를 켜고 끌 수 있어요.
- 사람에게 돌려주는 기능이 없어서 **운영자의 목소리와 개인 번호가 드러나지 않아요.** 070 서비스에서 착신 전환을 켜지 마세요.

## 1. 070 서비스에 넣을 것

| 설정 | 값 |
| --- | --- |
| 전화를 받는 방식 | **WebSocket** |
| WebSocket 주소 | `wss://api.audest.kr/phone/stream/<PHONE_WEBHOOK_KEY>` |
| 소리 형식 (고를 수 있으면) | μ-law 8000Hz 모노, base64 를 담은 JSON |
| 문자가 오면 (Webhook) | `POST https://api.audest.kr/phone/sms?key=<PHONE_WEBHOOK_KEY>` |
| 통화 연결음(컬러링) | `marketing/ars-audio/wav-8k/ring.wav` 올리기 |
| 착신 전환 | **끄기** |

문자는 한 번 오고 한 번 답하면 끝이라 WebSocket 이 필요 없어요.

### 받을 수 있는 형식

- **JSON**: `{"event":"start","start":{"callSid":"…","from":"…","mediaFormat":{"encoding":"audio/x-mulaw","sampleRate":8000}}}` → `{"event":"media","media":{"payload":"<base64>"}}` → `{"event":"dtmf","dtmf":{"digit":"1"}}` → `{"event":"stop"}`.
  우리도 같은 모양의 `media` 로 답하고, 손님이 끼어들면 `{"event":"clear"}` 를 보내요.
- **바이너리**: 소리 조각 그대로. 주소 끝에 `?codec=pcm16&rate=8000` 을 붙여요. `mulaw` · `alaw` · `pcm16` · `pcm16be`, 8000 · 16000 · 24000Hz.
- 업체 형식이 이것과 다르면 통화 서버 로그에 `[voice] 처음 보는 메시지` 가 남아요. 그 줄과 업체 문서를 보고 맞추면 돼요.
- **업체가 웹훅을 먼저 부르는 방식**(Twilio 등)이면 전화 웹훅에 `https://api.audest.kr/phone/voice?key=<PHONE_WEBHOOK_KEY>` 를 넣고 `.env` 에 `PHONE_STREAM_URL=wss://api.audest.kr/phone/stream` 을 넣어요. `PHONE_STREAM_URL` 을 비우면 예전처럼 한마디씩 주고받는 방식으로 돼요.

### 통화 서버 켜기

`docker compose up -d voice` (또는 `npm -w @aude/worker run voice`). 3010 포트이고 밖에서는 Tunnel 로만 들어와요.
관리자 › Audefend › **Tunnel 동기화** 를 누르면 `/phone/stream` 경로가 통화 서버로 이어져요.

## 2. `.env`

```
OPENROUTER_API_KEY=<OpenRouter 키>    # AI 답변. 없으면 전화는 버튼 안내만, 문자는 "지금은 어려워요"
PHONE_WEBHOOK_KEY=<무작위 값>          # openssl rand -hex 24
PHONE_IVR_NUMBER=070-5237-0764
PHONE_VOICE=Polly.Seoyeon             # AI 답을 읽는 목소리 (음성 서비스가 지원하는 한국어 음성)
TWILIO_AUTH_TOKEN=                    # Twilio 를 쓰면 (서명 확인)
TWILIO_ACCOUNT_SID=                   # 통화 중 8번을 누른 손님에게 문자를 보내려면 (선택)
TWILIO_SMS_FROM=
```

## 3. 전화 메뉴 (별표 뒤)

1 서비스 · 2 결제와 환불 · 3 장애와 공지(관리자 공지를 읽음) · 4 문자로 서버 관리 · 5 메시지 남기기(1분 녹음) · 7 AI 상담 · 8 문자로 이어 가기 · 9 다시 듣기

- 환불 · 결제 확인 · 장애처럼 사람이 봐야 하는 문의와 5번 녹음은 디스코드 관리자 채널로 와요. 번호는 끝 4자리만 와요.

## 4. AI 가 하지 않는 것

- 계정 · 결제 · 서버 정보를 보거나 바꾸지 않아요. 발신번호는 속일 수 있어서예요.
- 5자리가 넘는 숫자(카드번호 · 비밀번호 등)는 가린 뒤 AI 에 보내요. 대화는 메모리에 30분만 두고 DB 에 남기지 않아요.
- 한 번호가 1시간에 30번, 전체 600번까지만 답해요 (요금이 갑자기 늘지 않게).

## 5. 서버 관리 문자

계정 › 문자 관리에서 휴대폰 인증한 번호와 비밀번호 6자리를 등록한 뒤:
`목록 123456` · `켜기 1 123456` · `끄기 1 123456` · `재시작 1 123456` · `상태 1 123456` · `도움말`

비밀번호를 5번 틀리면 30분 잠겨요. IP 제한을 건 워크스페이스 서버는 문자로 다룰 수 없어요.

## 6. 음원

- 사이트가 재생하는 것: `apps/web/public/audio/ars/*.mp3`
- 070 서비스에 직접 올리는 것(8kHz 모노 WAV): `marketing/ars-audio/wav-8k/*.wav`
- 멘트 바꾸기: `marketing/ars-audio/make-ars.py` 의 `LINES` 를 고치고 `GEMINI_API_KEY=... python make-ars.py 이름`. `check-ars.py` 로 대본대로 읽었는지 확인해요.
- 연결음은 직접 만든 가락을 합성한 것이라 다른 곡의 저작권과 상관없어요.
