# 기업 기능 설정 (도메인 · 인증서 로그인 · SSO)

## 도메인 (DNS 는 Cloudflare, 구매는 OpenProvider)

`.env`
```
CF_API_TOKEN=          # 권한: Zone 편집 · DNS 편집 · Zone 설정 편집 · 방화벽 서비스 편집 · 캐시 비우기 · Email Routing 규칙 편집 · Analytics 읽기
                       #       계정: Email Routing 주소 편집 · Zone 만들기(계정 › 존 편집)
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

## 인증서 로그인

1. DNS: `cert.audest.kr` → Tunnel (다른 웹 주소와 같게)
2. Cloudflare › SSL/TLS › 클라이언트 인증서 › 호스트에 `cert.audest.kr` 추가 (mTLS 켜기)
3. Cloudflare › 규칙 › 관리형 변환 › **"TLS 클라이언트 인증 헤더 추가"** 켜기
4. `.env`: `CERT_HOST=cert.audest.kr`, `NEXT_PUBLIC_CERT_LOGIN_URL=https://cert.audest.kr/api/auth/cert`, `APP_HOSTS=cert.audest.kr`
- Caddy 로 직접 받는 경우: `CERT_VIA=caddy`, `CERT_PROXY_SECRET=<무작위>` 그리고 Caddy 에서 `tls { client_auth { mode require } }` + `header_up X-Aude-Cert-Fingerprint {http.request.tls.client.fingerprint}` + `header_up X-Aude-Cert-Secret <같은 값>`

## 회사 SSO

워크스페이스 › 보안 › 회사 SSO 에서 회사가 직접 설정해요 (OpenID Connect). 돌아올 주소는 `https://accounts.audest.kr/api/auth/sso/callback`.


## 서비스별 주소 (accounts · domain · business · dash.business · docs · api)

1. `.env`: `ACCOUNTS_URL=https://accounts.audest.kr`, `DOMAIN_URL=https://domain.audest.kr`, `BUSINESS_URL=https://business.audest.kr`, `BUSINESS_DASH_URL=https://dash.business.audest.kr`, `DOCS_URL=https://docs.audest.kr`, `API_URL=https://api.audest.kr`
2. DNS · Tunnel: 관리자 › Audefend › **Tunnel 동기화** 와 점검의 "웹 주소를 Tunnel 로" 를 누르면 이 주소들도 `dash` 와 같게 들어가요.
3. 소셜 로그인 돌아올 주소를 각 개발자 화면에서 **추가**해요 (예전 dash 주소는 확인이 끝난 뒤 지워요).
   - Discord: `https://accounts.audest.kr/api/auth/discord/callback`
   - Google: `https://accounts.audest.kr/api/auth/google/callback`
   - GitHub: `https://accounts.audest.kr/api/auth/github/callback` (GitHub OAuth 앱은 주소를 하나만 받아요. `https://accounts.audest.kr` 로 바꿔 주세요)
   - 카카오 · 네이버: `https://accounts.audest.kr/api/auth/kakao/callback`, `.../naver/callback` · `.env` 에 `KAKAO_CLIENT_ID/SECRET`, `NAVER_CLIENT_ID/SECRET` 을 넣으면 버튼이 나와요.
   - 회사 SSO 를 이미 쓰는 고객이 있으면 `https://accounts.audest.kr/api/auth/sso/callback` 로 바꿔 달라고 알려 주세요.
4. 주소를 비워 두면 예전처럼 dash 에서 모두 동작해요.

### audest.kr DNS 지금 상태 (2026-12-15)

- `dash` · `accounts` · `domain` · `business` · `dash.business` · `docs` · `api` 는 `audest.kr` 로 가는 CNAME(프록시 켬)으로 넣어 뒀어요.
- `audest.kr` 자체는 아직 비어 있어요. 터널을 만들고 `CF_TUNNEL_ID` 를 넣은 뒤 위의 버튼을 누르면 모두 터널로 바뀌어요.
- **`dash.business.audest.kr` 은 인증서가 따로 필요해요.** 무료 인증서는 `*.audest.kr` 한 단계까지만 덮어요. Cloudflare › SSL/TLS › 엣지 인증서에서 Advanced Certificate Manager(유료)로 `*.business.audest.kr` 을 넣거나, `BUSINESS_DASH_URL` 을 `https://business-dash.audest.kr` 처럼 한 단계 주소로 바꿔 주세요.

## 기업 고객 켜기

관리자 › 기업 · 로그인 에서 워크스페이스를 **기업으로** 바꾸면 SSO · 접속 IP 제한 · 인증서 로그인 · Audest Identity · 기록 내보내기 · 멤버 로그아웃이 열려요. 도입 문의도 같은 화면에 모여요.
