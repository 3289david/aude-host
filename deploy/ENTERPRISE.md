# 기업 기능 설정 (도메인 · 인증서 로그인 · SSO)

## 도메인 (DNS 는 Cloudflare, 구매는 OpenProvider)

`.env`
```
CF_API_TOKEN=          # 권한: Zone 편집 · DNS 편집 · Zone 설정 편집 · 방화벽 서비스 편집 · 캐시 비우기 · Email Routing 규칙 편집 · Analytics 읽기
                       #       계정: Email Routing 주소 편집 · Workers 스크립트 편집(메일함) · Zone 만들기(계정 › 존 편집)
CF_ACCOUNT_ID=
OPENPROVIDER_USERNAME=
OPENPROVIDER_PASSWORD=
OPENPROVIDER_HANDLE=   # 등록자 연락처 핸들 (OpenProvider › 연락처 에서 Lab Audest 로 만든 것)
DOMAIN_PRICES=com=19000,kr=23000   # 판매 가격(원, 1년). 비우면 기본표
MAIL_SPF=a:mail.audest.kr          # 손님 도메인 메일 보내기에 쓸 SPF (우리 메일 서버)
```
- OpenProvider › 설정 › API 에서 **우리 서버 IP 를 허용**해야 로그인돼요.
- OpenProvider 가 없거나 등록이 실패하면 결제한 도메인은 **관리자 › 도메인 대기열** 에 들어가요 (`GET/POST /api/admin/zones`).
- .kr · .co.kr 은 OpenProvider 에서 한국 등록자 정보가 필요할 수 있어요. 핸들에 국내 주소를 넣어 두세요.

## 메일함

- 손님이 메일함을 만들면 Cloudflare 에 `audest-mail` Worker 를 올리고, 받은 메일을 `https://api.audest.kr/mail/inbound` 로 넘겨요. 토큰에 **Workers 스크립트 편집** 권한이 있어야 해요.
- Worker 와 우리 서버는 `ENCRYPTION_KEY` 로 만든 키로 서로 확인해요. `ENCRYPTION_KEY` 나 `API_URL` 을 바꾸면 메일함을 하나 새로 만들어 Worker 를 다시 올려 주세요.
- 첨부 파일은 `CLOUD_DIR/mail` 에 쌓여요. 백업할 때 이 폴더도 함께 해 주세요.

## 인증서 로그인

1. DNS: `cert.audest.kr` (다른 웹 주소와 같게)
2. Cloudflare › SSL/TLS › 클라이언트 인증서 › 호스트에 `cert.audest.kr` 추가 (mTLS 켜기)
3. Cloudflare › 규칙 › 관리형 변환 › **"TLS 클라이언트 인증 헤더 추가"** 켜기
4. `.env`: `CERT_HOST=cert.audest.kr`, `NEXT_PUBLIC_CERT_LOGIN_URL=https://cert.audest.kr/api/auth/cert`, `APP_HOSTS=cert.audest.kr`
- Caddy 로 직접 받는 경우: `CERT_VIA=caddy`, `CERT_PROXY_SECRET=<무작위>` 그리고 Caddy 에서 `tls { client_auth { mode require } }` + `header_up X-Aude-Cert-Fingerprint {http.request.tls.client.fingerprint}` + `header_up X-Aude-Cert-Secret <같은 값>`

## 회사 SSO

워크스페이스 › 보안 › 회사 SSO 에서 회사가 직접 설정해요 (OpenID Connect). 돌아올 주소는 `https://accounts.audest.kr/api/auth/sso/callback`.


## 서비스별 주소 (accounts · domain · business · business-dash · docs · api)

1. `.env`: `ACCOUNTS_URL=https://accounts.audest.kr`, `DOMAIN_URL=https://domain.audest.kr`, `BUSINESS_URL=https://business.audest.kr`, `BUSINESS_DASH_URL=https://business-dash.audest.kr`, `DOCS_URL=https://docs.audest.kr`, `CLOUD_URL=https://cloud.audest.kr`, `API_URL=https://api.audest.kr`
2. DNS: `.env` 에 `WEB_DIRECT=1` 을 넣고 worker 를 켜면 자동으로 맞춰져요 (`deploy/DNS.md` 의 '포트포워딩으로 직접 받기').
3. 소셜 로그인 돌아올 주소를 각 개발자 화면에서 **추가**해요 (예전 dash 주소는 확인이 끝난 뒤 지워요).
   - Discord: `https://accounts.audest.kr/api/auth/discord/callback`
   - Google: `https://accounts.audest.kr/api/auth/google/callback`
   - GitHub: `https://accounts.audest.kr/api/auth/github/callback` (GitHub OAuth 앱은 주소를 하나만 받아요. `https://accounts.audest.kr` 로 바꿔 주세요)
   - 카카오 · 네이버: `https://accounts.audest.kr/api/auth/kakao/callback`, `.../naver/callback` · `.env` 에 `KAKAO_CLIENT_ID/SECRET`, `NAVER_CLIENT_ID/SECRET` 을 넣으면 버튼이 나와요.
   - 회사 SSO 를 이미 쓰는 고객이 있으면 `https://accounts.audest.kr/api/auth/sso/callback` 로 바꿔 달라고 알려 주세요.
4. 주소를 비워 두면 예전처럼 dash 에서 모두 동작해요.

## 기업 고객 켜기

관리자 › 기업 · 로그인 에서 워크스페이스를 **기업으로** 바꾸면 SSO · 접속 IP 제한 · 인증서 로그인 · Audest Identity · 기록 내보내기 · 멤버 로그아웃이 열려요. 도입 문의도 같은 화면에 모여요.
