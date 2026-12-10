# Audest Hosting

마인크래프트, 디스코드/텔레그램 봇, 게임 서버, 애플리케이션, 데이터베이스, Lavalink, TeamSpeak, LXC VPS 호스팅 플랫폼.

## 구성

| 경로 | 역할 |
|---|---|
| `apps/web` | Next.js 16 웹 (랜딩, 대시보드, 서버 패널, 결제, 포인트, 관리자, 공개 API v1) |
| `apps/worker` | 백그라운드 작업: 가상화폐 입금 감지, 만료/정지/삭제, 리소스 수집, 크래시 감지·자동 재시작, 헬스체크, 선주문 이행, 플러그인 빌드, 배포 복구 |
| `apps/bot` | discord.js 봇: 서버 원격 제어, 티켓, 포인트 적립, AI 모더레이션/요약, 멘션 가드, 안티스팸, 임시 음성채널, 자동 갱신 패널(노드/통계/링크트리/규칙), 크래시 알림, 설문/투표 |
| `apps/ssh-gateway` | `ssh <코드>@ssh.audest.kr` 1회용 코드 SSH 게이트웨이 |
| `apps/mc-shield` | 마인크래프트 접속 방어 프록시 (봇 접속·핑·로그인 폭주 차단, 서버 목록 캐시, 공격 모드 재접속 확인) |
| `apps/lxc-agent` | LXC 노드 에이전트 (Incus CLI 래퍼). 각 VPS 노드 호스트에 따로 설치 |
| `packages/db` | Drizzle ORM 스키마와 마이그레이션 (PostgreSQL) |
| `packages/core` | 공용 로직: Pterodactyl/LXC 통합 서버 조작, 결제, 포인트, AI, Cloudflare, GitHub 배포, Modrinth/Paper 등 |

## 설치

```bash
cp .env.example .env          # 값 채우기
npm install
npm run db:migrate            # packages/db/drizzle 의 SQL 적용
npm run dev:web               # http://localhost:3000
npm run dev:worker
npm run dev:bot
```

웹에서 가입한 뒤 첫 관리자를 지정합니다.

```bash
DATABASE_URL=... npm run make-admin -- you@example.com
```

운영 배포는 `deploy/docker-compose.yml` (웹/워커/봇/SSH 게이트웨이/Postgres) 을 참고하세요.

## 처음 설정 순서 (관리자 화면)

가격·플랜·템플릿은 코드에 넣지 않았습니다. 관리자 화면에서 직접 등록해야 주문이 열립니다.

1. **노드**: Pterodactyl 노드는 패널 노드 ID 로, LXC 노드는 에이전트 URL/비밀값으로 등록. 판매 가능 RAM/디스크를 적으면 그 범위 안에서 자동 배정합니다.
2. **서버 템플릿**: "Pterodactyl 에그 가져오기"로 패널의 egg 를 카테고리(MINECRAFT, DISCORD_BOT, TELEGRAM_BOT, GAME, APP, DATABASE, LAVALINK, VOICE)에 연결. 사용자 지정 Docker 이미지를 허용할 템플릿은 "사용자 지정 이미지 허용"을 켭니다. VPS 템플릿은 LXC 이미지(`ubuntu:24.04` 등)를 적습니다.
3. **상품 · 가격**: 카테고리별 플랜(RAM/CPU/디스크/백업/포트/가격/무료 여부).
4. **결제**: 은행계좌, 크립토 지갑 주소, 쿠폰.
5. **프로모션**: 홍보 과제, 포인트샵 상품, 역할샵, 레벨 역할.
6. **사이트 설정**: `legal.terms`, `legal.refund`, `legal.fair-use`, `legal.privacy` 키에 `{"content":"마크다운","updatedAt":"YYYY-MM-DD"}` 로 약관 본문을 넣습니다. 약관 문구는 직접 작성해야 합니다.
7. **디스코드**: 봇 초대 후 `/설정 채널생성` 으로 채널을 자동 생성하거나, 관리자 화면 디스코드 설정에 채널 ID 를 직접 입력. `aiModeration=on` 으로 AI 모더레이션, `rewards` 키에 JSON 으로 적립 수치를 바꿀 수 있습니다.

## 외부 서비스별 준비

### Pterodactyl
- Application API 키(`PTERO_APP_KEY`)와 **루트 관리자 계정의** Client API 키(`PTERO_CLIENT_KEY`)가 필요합니다. 모든 서버 조작(콘솔/파일/백업/스케줄)은 Client API 로 합니다.
- 브라우저가 Wings 웹소켓에 직접 붙으므로 각 노드의 `/etc/pterodactyl/config.yml` 에 `allowed_origins: ["https://dash.audest.kr"]` 를 추가하세요. 업로드도 브라우저에서 Wings 로 직접 갑니다.
- 노드 이전은 Pterodactyl 의 공개 API 에 전송 엔드포인트가 없어 "백업 → 새 노드에 생성 → 백업 파일 내려받아 압축 해제 → 기존 서버 삭제" 방식으로 구현했습니다. 백업 저장소(local/S3)가 정상이어야 합니다.
- 텔레그램 봇 템플릿은 `BOT_TOKEN` (변경 시 `TELEGRAM_TOKEN_VAR`), 선택적으로 `WEBHOOK_URL`, `WEBHOOK_SECRET` 변수가 있는 egg 를 쓰세요.

### LXC 노드 (VPS)
- 노드 호스트에 Incus(또는 LXD, `LXC_BIN=lxc`) 를 설치하고 쿼터를 지원하는 스토리지 풀(zfs/btrfs/lvm)을 기본으로 둡니다.
- `apps/lxc-agent` 를 `/opt/aude-lxc-agent` 로 복사 → `npm install` (node-pty 빌드에 `build-essential python3` 필요) → `.env` 작성 → `deploy/aude-lxc-agent.service` 등록.
- 에이전트는 HTTPS 리버스 프록시(예: Caddy) 뒤에 두고, 관리자 화면 노드 설정에 `agentUrl`, `agentSecret` 을 같은 값으로 넣습니다. 고정 IP 를 줄 경우 "LXC IP 풀"에 주소를 등록합니다.

### SSH 게이트웨이
```bash
ssh-keygen -t ed25519 -f /etc/aude/ssh_host_ed25519_key -N ""
```
`ssh.audest.kr` DNS 를 게이트웨이 서버로 향하게 하고 22번 포트를 엽니다.

### 결제
- **무통장 입금**: 은행 입금 알림을 받아 `/api/webhooks/bank` 로 `{id, depositorName, amount, depositedAt}` 를 보내는 중계가 필요합니다. 헤더 `X-Aude-Signature` = `hex(HMAC-SHA256(BANK_WEBHOOK_SECRET, 본문))`. 하나은행 가상계좌 API 는 기업 계약이 필요해 이 중계 부분은 계약한 방식(가상계좌 PG, 입금 알림 서비스 등)에 맞춰 붙여야 합니다. 중계가 없으면 관리자 > 주문 · 입금에서 통장 입금을 수동 등록하면 입금자명+금액으로 자동 매칭됩니다.
- **그로블**: 공개된 웹훅 명세를 찾지 못해, 서명 헤더/주문 ID 필드/금액 필드/완료 상태값을 환경변수(`GROBLE_*`)로 맞추도록 했습니다. 그로블에서 받은 실제 명세에 맞춰 값을 채우세요.
- **가상화폐**: 관리자 화면에 지갑 주소를 등록하면, 주문마다 금액 끝자리를 다르게 해서 같은 주소로 받아도 구분합니다. TRON(TronGrid), BTC(mempool.space), LTC(litecoinspace.org), Solana(RPC) 를 1분마다 조회합니다. 금액이 다르게 들어오면 "크립토 검수"로 넘어갑니다. 시세는 CoinGecko.
- **휴대폰 본인인증**: PortOne(아임포트) V1 본인인증. 같은 명의(CI)로 다른 계정이 인증하면 거부합니다.

### Cloudflare
- `CF_API_TOKEN` 은 해당 zone 의 DNS 편집 + SSL and Certificates(Custom Hostnames) 편집 권한.
- 커스텀 도메인은 Cloudflare for SaaS 를 켜고 fallback origin 을 만든 뒤 `CF_SAAS_CNAME_TARGET` 에 적습니다.
- 마인크래프트 서브도메인은 A + `_minecraft._tcp` SRV 레코드로 만들어 포트 없이 접속됩니다.

### AI
- Anthropic API 키. 모델 3단계(빠름/균형/고성능)는 `AI_MODEL_*` 로 바꿀 수 있고, 사용 토큰만큼 AI 크레딧이 차감됩니다.
- 위험도 HIGH 작업(삭제, 복원, 정지, 밴, OP 등)은 실행하지 않고 승인 대기열에 넣습니다.
- 플러그인 메이커는 워커 호스트에서 `mvn package` 로 컴파일하고(JDK 21 과 Maven 필요, Docker 이미지에 포함), 네트워크/프로세스 실행/리플렉션/파일 삭제 등을 정적 검사로 막습니다.

## 만료 · 복구 정책

- 만료되면 서버는 정지(EXPIRED)되고 데이터는 `EXPIRED_RETENTION_DAYS`(기본 30일) 동안 보관됩니다.
- 보관 기간 안에 갱신(유료 결제 또는 무료 갱신)하면 기존 데이터 그대로 복구되고 자동으로 시작됩니다.
- 삭제 3일 전에 마지막 안내 메일/알림을 보내고, 기간이 지나면 서버와 백업, 도메인이 삭제됩니다.
- 관리자 정지(SUSPENDED)는 갱신해도 풀리지 않습니다.

## 공개 API

`/docs/api` 페이지 참고. 계정 설정에서 토큰(`aude_...`)을 발급하고 `Authorization: Bearer` 로 호출합니다.

## 알려진 한계

- 번역(i18n)은 상단 메뉴, 랜딩, 로그인/가입 문구에만 들어가 있습니다. 나머지 화면은 한국어입니다.
- Forge/NeoForge 모드팩은 설치기 실행이 필요해, 해당 로더용 egg 의 버전 변수를 설정한 뒤 재설치하는 방식입니다.
- 정적 파일 서버 모드 토글은 플래그만 저장합니다. 실제 정적 서빙은 정적 서버용 egg(예: nginx)로 만든 템플릿을 써야 합니다.
- 디스코드 "인증 타이틀" 적립은 `verifiedRoleId` 역할을 가진 연동 회원에게 하루 한 번 지급하는 방식으로 해석했습니다.


## 마인크래프트 접속 방어 (mc-shield)

```
플레이어 ─▶ mc-shield (:25565) ─▶ 게임 서버 (노드 IP:포트)
```

실드가 막는 것 (L7, 마인크래프트 프로토콜 단계)

- 깨진 패킷, 이상한 주소·닉네임, 아무것도 안 보내고 붙잡고 있는 연결
- IP 당 동시 연결·새 연결·핑·로그인 속도 초과, 같은 닉네임 로그인 폭주 → 반복하면 10분 차단
- 서버 목록 핑은 실드가 캐시로 답함 → 핑 폭주가 게임 서버에 닿지 않음
- 초당 새 연결이 `MC_SHIELD_ATTACK_CPS` 를 넘으면 공격 모드: 처음 보는 IP 는 한 번 끊고, 사람처럼 잠시 뒤 다시 들어오면 통과 (한 번 통과하면 6시간 기억)

실드가 못 막는 것: 회선을 가득 채우는 대량 트래픽(L3/L4). 이건 실드를 올린 서버의 호스팅 업체 DDoS 방어가 맡아야 합니다.

설정

1. 실드를 DDoS 방어가 있는 서버에 올리고 `MC_SHIELD_IP` 에 그 공개 IP 를 넣습니다. 이후 만드는 마인크래프트 서브도메인은 실드를 가리킵니다. (이미 만든 서브도메인은 한 번 지웠다가 다시 만들어야 합니다.)
2. 게임 노드 방화벽에서 마인크래프트 포트는 실드 IP 에서만 들어오게 막습니다. 그렇지 않으면 공격자가 노드 IP 로 바로 들어와 실드를 우회합니다.
3. 플레이어 진짜 IP 가 필요하면 `MC_SHIELD_PROXY_PROTOCOL=true` 와 Paper `config/paper-global.yml` 의 `proxies.proxy-protocol: true` 를 함께 켭니다.
4. 상태 확인: `curl -H "Authorization: Bearer $MC_SHIELD_STATS_TOKEN" http://127.0.0.1:9105/`

```bash
npm run dev:shield     # 로컬 실행
npm run test:shield    # 가짜 게임 서버로 정상 접속·공격 상황 테스트
```
