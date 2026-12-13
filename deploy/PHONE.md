# 070 대표번호(070-5237-0764)로 서버 관리 · 문자 관리

손님은 휴대폰 인증한 번호로 대표번호에 **전화**하거나 **문자**를 보내서 서버를 켜고, 끄고, 다시 시작하고, 상태를 볼 수 있어요.
Audest 는 전화 · 문자가 올 때마다 **웹훅(Webhook)** 을 받아서 답해요. **WebSocket 이 아니라 Webhook 을 고르세요.**

## 1. 070 서비스 설정 (통신사 · 인터넷전화 관리 화면)

| 설정 | 값 |
| --- | --- |
| 이벤트 받는 방식 | **Webhook** (WebSocket 아님) |
| 전화가 오면 (Voice / Incoming call) | `POST https://dash.audest.kr/api/phone/voice?key=<PHONE_WEBHOOK_KEY>` |
| 문자가 오면 (SMS / Incoming message) | `POST https://dash.audest.kr/api/phone/sms?key=<PHONE_WEBHOOK_KEY>` |
| 보내는 형식 | `application/x-www-form-urlencoded` (폼). 필드: `From`(건 번호), `Body`(문자 내용), `Digits`(누른 숫자), `CallSid` · `MessageSid` |
| 응답 형식 | TwiML (XML). 전화는 `<Say>` · `<Gather>` 로 안내하고, 문자는 `<Message>` 로 답장 |

- Twilio · SignalWire 처럼 **TwiML 을 지원하는 서비스**면 위 주소만 넣으면 바로 돼요. Twilio 는 `?key=` 대신 서명(`X-Twilio-Signature`)으로 확인하니 `TWILIO_AUTH_TOKEN` 만 넣어도 돼요.
- 지금 쓰는 070 서비스가 TwiML 을 지원하지 않으면 두 가지 중 하나를 해요.
  1. 070 번호의 전화 · 문자를 **착신 전환**하거나 **SIP 트렁크**로 Twilio · SignalWire 번호에 넘긴다.
  2. 서비스 이름을 알려 주시면 그 서비스의 웹훅 형식(JSON 등)과 답장 API 에 맞게 `apps/web/src/app/api/phone/*` 를 맞춰요.

## 2. `.env`

```
PHONE_IVR_NUMBER=070-5237-0764          # 화면에 보여 줄 번호 (안 넣어도 이 번호)
PHONE_WEBHOOK_KEY=<길고 무작위한 값>       # 웹훅 주소의 ?key= 값. openssl rand -hex 24
TWILIO_AUTH_TOKEN=                       # Twilio 를 쓰면 (서명 확인)
PHONE_VOICE=Polly.Seoyeon                # 한국어 음성 (서비스에 맞게)
```

## 3. 손님이 쓰는 법

- 계정 › 전화 탭에서 **휴대폰 인증한 번호**와 **비밀번호 6자리**를 등록해요. 다른 번호로는 등록이 안 돼요.
- **전화**: 대표번호로 전화 → 비밀번호 6자리 → 서버 번호 → 켜기 1 · 끄기 2 · 다시 시작 3 · 상태 4
- **문자**: 대표번호로 보내요. 끝에는 늘 비밀번호를 붙여요.
  - `목록 123456` → 서버 목록과 켜짐 · 꺼짐
  - `켜기 1 123456` · `끄기 1 123456` · `재시작 1 123456` · `상태 1 123456`
  - `도움말` → 사용법
- 비밀번호를 5번 틀리면 30분 잠겨요. IP 제한을 건 워크스페이스 서버는 전화 · 문자로 다룰 수 없어요.
- 통화 · 문자 기록은 계정 › 전화 탭에 남아요.

## 4. 확인

```bash
# 키가 맞으면 TwiML 이 와요 (등록 안 된 번호라 안내 문구)
curl -s -X POST "https://dash.audest.kr/api/phone/sms?key=$PHONE_WEBHOOK_KEY" -d "From=01000000000" -d "Body=도움말"
```
