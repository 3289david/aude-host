# 대표번호(070-5237-0764): 문자로 서버 관리 · ARS 자동 안내

손님은 휴대폰 인증한 번호로 대표번호에 **문자**를 보내서 서버를 켜고, 끄고, 다시 시작하고, 상태를 볼 수 있어요.
Audest 는 문자가 올 때마다 **웹훅(Webhook)** 을 받아서 답장해요. **WebSocket 이 아니라 Webhook 을 고르세요.**

## 1. 070 문자 서비스 설정

| 설정 | 값 |
| --- | --- |
| 이벤트 받는 방식 | **Webhook** (WebSocket 아님) |
| 전화가 오면 (수신 전화 · Incoming call) | `POST https://dash.audest.kr/api/phone/voice?key=<PHONE_WEBHOOK_KEY>` (ARS) |
| 문자가 오면 (수신 문자 · Incoming message) | `POST https://dash.audest.kr/api/phone/sms?key=<PHONE_WEBHOOK_KEY>` |
| 보내는 형식 | 폼(`application/x-www-form-urlencoded`). 필드: `From`(보낸 번호), `Body`(문자 내용), `MessageSid`(선택) |
| 답장 | 응답 본문의 TwiML `<Response><Message>…</Message></Response>` 를 문자로 보내요 |

- Twilio · SignalWire 처럼 TwiML 을 지원하는 서비스면 위 주소만 넣으면 돼요. Twilio 는 서명(`X-Twilio-Signature`)으로 확인하니 `TWILIO_AUTH_TOKEN` 을 넣어요.
- 지금 쓰는 070 서비스의 웹훅 형식이 다르면(JSON, 답장을 따로 API 로 보내는 방식 등) 서비스 이름을 알려 주세요. `apps/web/src/app/api/phone/sms/route.ts` 를 그 형식에 맞춰요.

## 2. `.env`

```
PHONE_IVR_NUMBER=070-5237-0764     # 화면에 보여 줄 번호 (안 넣어도 이 번호)
PHONE_WEBHOOK_KEY=<무작위 값>        # 웹훅 주소의 ?key= 값. openssl rand -hex 24
TWILIO_AUTH_TOKEN=                  # Twilio 를 쓰면 (서명 확인)
```

## 3. 손님이 쓰는 법

- 계정 › 문자 관리 탭에서 **휴대폰 인증한 번호**와 **비밀번호 6자리**를 등록해요. 다른 번호는 등록이 안 돼요.
- 대표번호로 문자를 보내요. 끝에는 늘 비밀번호를 붙여요.
  - `목록 123456` → 서버 번호와 켜짐 · 꺼짐
  - `켜기 1 123456` · `끄기 1 123456` · `재시작 1 123456` · `상태 1 123456`
  - `도움말` → 사용법
- 비밀번호를 5번 틀리면 30분 잠겨요. IP 제한을 건 워크스페이스 서버는 문자로 다룰 수 없어요.
- 기록은 계정 › 문자 관리 탭에 남아요.

## 4. 확인

```bash
curl -s -X POST "https://dash.audest.kr/api/phone/sms?key=$PHONE_WEBHOOK_KEY" -d "From=01000000000" -d "Body=도움말"
```

## 5. ARS (전화 자동 안내)

대표번호로 전화가 오면 사람이 받지 않고 **음성 합성(TTS)** 으로만 안내해요. 착신 전환 · 상담원 연결이 없어서 **운영자 목소리와 개인 번호가 전혀 드러나지 않아요.**

- 1번 서비스 안내 · 2번 결제 · 환불 · 3번 장애 · 공지(관리자 › 공지에 켜 둔 것을 읽어 줌) · 4번 문자로 서버 관리 방법 · 5번 메시지 남기기(1분 녹음) · 0번 문의 방법 · 9번 다시 듣기
- 5번으로 남긴 음성 메시지는 디스코드 관리자 채널에 녹음 주소와 번호 끝 4자리만 알려요.
- 070 서비스에 **착신 전환 · 돌려주기를 켜지 마세요.** 켜면 전화가 개인 휴대폰으로 갈 수 있어요.
- 음성은 `PHONE_VOICE` 로 바꿀 수 있어요 (기본 `Polly.Seoyeon`, 한국어 여성 음성). 서비스가 지원하는 한국어 음성 이름을 넣어요.
