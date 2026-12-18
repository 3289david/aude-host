# DNS · 방어 설정 전부

목표: **집 서버 IP 가 어떤 주소에도 나오지 않게.** 웹은 Cloudflare Tunnel, 게임 · 봇 · DB · SSH · SFTP 는 게이트웨이를 거쳐요.
다 하고 나면 **관리자 › Audefend › 점검** 이 모두 초록이어야 해요.

예시 값: 게이트웨이 1 = `203.0.113.10`, 게이트웨이 2 = `198.51.100.20`, Tunnel ID = `abcd-1234`.

## 0. 포트포워딩으로 직접 받기 (지금 쓰는 방식)

터널을 만들지 않아요. 2번(Tunnel)과 3번 표의 `cfargotunnel.com` 줄은 건너뛰어요.

1. 공유기에서 **TCP 80 · 443** 을 서버 내부 IP 로 포트포워딩해요. 게임 서버 포트도 같은 방법으로 열어요.
2. 서버에 Caddy 를 설치하고 `deploy/Caddyfile` 을 넣어요. `sudo apt install caddy` → `sudo cp deploy/Caddyfile /etc/caddy/Caddyfile` → `sudo systemctl reload caddy`
3. `.env` 에 `WEB_DIRECT=1`, `CF_API_TOKEN`, `CF_ACCOUNT_ID` 를 넣고 `docker compose up -d` 로 켜요.
   worker 가 서버 IP 를 알아내서 `audest.kr` 에 넣고, IP 가 바뀌면 2분 안에 고쳐요. 고정 IP 면 `SERVER_IP` 에 적어도 돼요.
4. Cloudflare › SSL/TLS › 모드는 **전체(Full)** 예요.

- 웹 주소는 프록시를 켜 둬서 손님에게 서버 IP 가 보이지 않아요. 게임 · SSH 주소는 프록시를 쓸 수 없어서 IP 가 보여요.
- 인터넷 회사가 공인 IP 를 주지 않는 회선(CGNAT)이면 포트포워딩이 되지 않아요. 공유기의 WAN IP 와 worker 로그의 IP 가 같은지 확인해 주세요.

## 1. Cloudflare API 토큰

Cloudflare › 내 프로필 › API 토큰 › 만들기 (사용자 지정). 권한:

| 범위 | 권한 |
| --- | --- |
| 영역(Zone) · DNS | 편집 |
| 영역 · 영역 설정 | 편집 |
| 영역 · 방화벽 서비스 | 편집 (자동 차단을 Cloudflare 에도 걸 때) |
| 영역 · SSL 및 인증서 | 편집 (고객 도메인 SSL) |
| 영역 · 영역 | 읽기 |
| 계정 · Cloudflare Tunnel | 편집 |

대상 영역: audest.kr · krl.kr · mine.pub. `.env` 에 `CF_API_TOKEN`, `CF_ZONE_ID`(audest.kr), `CF_ZONES=krl.kr=존ID,mine.pub=존ID`.

## 2. Cloudflare Tunnel (집 서버)

```bash
# 집 서버에서
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" | sudo tee /etc/apt/sources.list.d/cloudflared.list
sudo apt update && sudo apt install -y cloudflared
```

Cloudflare › Zero Trust › 네트워크 › 터널 › 터널 만들기 (Cloudflared) → 나오는 `sudo cloudflared service install <토큰>` 실행.
터널 ID 와 계정 ID 를 `.env` 의 `CF_TUNNEL_ID`, `CF_ACCOUNT_ID` 에 넣어요. **경로(Public Hostname)는 직접 넣지 않아요**: 관리자 › Audefend › Tunnel 동기화가 채워요.

## 3. audest.kr 존

| 이름 | 종류 | 값 | 프록시 | 누가 |
| --- | --- | --- | --- | --- |
| `audest.kr` | CNAME | `abcd-1234.cfargotunnel.com` | 켬 (주황) | 점검 › "웹 주소를 Tunnel 로" |
| `dash` | CNAME | `abcd-1234.cfargotunnel.com` | 켬 | 같음 |
| `accounts` · `domain` · `business` · `business-dash` · `docs` · `api` | CNAME | `abcd-1234.cfargotunnel.com` | 켬 | 같음 (`ACCOUNTS_URL` · `DOMAIN_URL` · `BUSINESS_URL` · `BUSINESS_DASH_URL` · `DOCS_URL` · `API_URL`, ENTERPRISE.md) |
| `panel` | CNAME | `abcd-1234.cfargotunnel.com` | 켬 | 같음 (`SHIELD_PANEL_ORIGIN` 필요) |
| `node1` (Wings) | CNAME | `abcd-1234.cfargotunnel.com` | 켬 | 같음 (`CF_TUNNEL_EXTRA` 필요) |
| `proxy` (고객 도메인용) | CNAME | `abcd-1234.cfargotunnel.com` | 켬 | 직접 (`CF_TUNNEL_EXTRA=proxy.audest.kr=http://127.0.0.1:3000`) |
| `join` | A | `203.0.113.10` | 끔 (회색) · TTL 60 | **자동** (worker 가 1분마다, 살아 있는 게이트웨이만) |
| `join` | A | `198.51.100.20` | 끔 · TTL 60 | **자동** |
| `ssh` | CNAME | `join.audest.kr` | 끔 | **자동** · SSH: `ssh 코드@ssh.audest.kr` (포트 22) |
| `sftp` | CNAME | `join.audest.kr` | 끔 | **자동** · SFTP: `sftp.audest.kr:2022` |
| `play` | CNAME | `join.audest.kr` | 끔 | **자동** · 마인크래프트 기본 주소 `play.audest.kr:포트` |
| `game` · `voice` · `db` · `lavalink` · `bot` · `srv` | CNAME | `join.audest.kr` | 끔 | **자동** · 서버 종류별 기본 주소 (게임 · 음성 · DB · Lavalink · 봇 · 일반) |
| `mail` | A | 메일 게이트웨이 IP (예: `203.0.113.10`) | 끔 | 직접 |
| `audest.kr` | TXT | `v=spf1 ip4:203.0.113.10 -all` | | 직접 |
| `aude._domainkey` | TXT | `docker compose exec mail sh -c 'cat /etc/opendkim/keys/*.txt'` 의 `p=…` | | 직접 |
| `_dmarc` | TXT | `v=DMARC1; p=quarantine; rua=mailto:dmarc@audest.kr` | | 직접 |
| `audest.kr` | CAA | `0 issue "letsencrypt.org"` · `0 issue "pki.goog"` · `0 issue "digicert.com"` | | 직접 (선택) |

- `.env`: `SHIELD_PANEL_ORIGIN=http://127.0.0.1:<패널 포트>`, `CF_TUNNEL_EXTRA=node1.audest.kr=http://127.0.0.1:8080,proxy.audest.kr=http://127.0.0.1:3000`, `CF_SAAS_CNAME_TARGET=proxy.audest.kr`.
- Cloudflare › SSL/TLS › 사용자 지정 호스트 이름 › **대체 원본(fallback origin)** = `proxy.audest.kr`.
- Pterodactyl 노드 설정: FQDN `node1.audest.kr`, **Behind Proxy** 켬, 데몬 포트 `443`, SSL 끔 (Tunnel 이 HTTPS 를 맡음). Wings `config.yml` 의 `api.port: 8080`, `ssl.enabled: false`.
- **집 IP 를 가리키던 A 레코드는 모두 지워요** (예전 Caddy 용 `audest.kr`, `dash`, `*.mine.pub` 등). "웹 주소를 Tunnel 로" 버튼이 우리 웹 주소는 알아서 바꿔요.
- 집 서버에서 메일을 바로 보내면 메일 헤더에 집 IP 가 남아요. 메일은 게이트웨이를 거쳐 보내요 (5번).

## 4. krl.kr · mine.pub 존

| 이름 | 종류 | 값 | 프록시 | 누가 |
| --- | --- | --- | --- | --- |
| `*` | CNAME | `abcd-1234.cfargotunnel.com` | 켬 | 점검 › "웹 주소를 Tunnel 로" (서브도메인 웹사이트용) |
| `play` 등 게임 · 봇 · DB 주소 | CNAME | `join.audest.kr` | 끔 | **자동** (주소를 만들 때) |
| `_minecraft._tcp.play` | SRV | `0 5 <서버 포트> join.audest.kr` | | **자동** |
| `shop` 등 고객 웹 앱 | CNAME | `abcd-1234.cfargotunnel.com` | 켬 | **자동** |

예전에 만든 주소(집 IP 를 가리키는 A)는 worker 가 10분마다 새 방식으로 옮겨요. 점검 › "예전 주소 옮기기"로 바로 옮길 수도 있어요.

## 5. 게이트웨이와 집 서버

`apps/shield-agent/README.md` 의 순서대로 해요. 메일까지 숨기려면 **게이트웨이 1** 과 **집 서버 터널 1** 을 `MAIL=1` 로 실행해요:

```bash
# 게이트웨이 1
sudo MAIL=1 SHIELD_LINK_MBPS=1000 bash gateway-setup.sh 1 https://dash.audest.kr ags_xxx <집 서버 공개키>
# 집 서버
sudo MAIL=1 bash deploy/shield/origin-setup.sh 1 203.0.113.10 <게이트웨이 1 공개키>
```

- 게이트웨이 1 의 VPS 회사에 **25번 포트 열기**와 **역방향 DNS(PTR) `203.0.113.10 → mail.audest.kr`** 를 요청해요.
- 게이트웨이 VPS 는 디도스 방어가 기본 포함된 곳으로 (회선보다 큰 공격은 그 회사가 막아야 해요).

## 6. 집 서버 마무리

- **공유기 포트 포워딩을 모두 닫아요** (80 · 443 · 22 · 25565 · 2022 등). 집 서버는 밖으로 나가는 연결(WireGuard · Tunnel)만 쓰면 돼요. 이게 닫혀야 집 IP 가 알려져도 공격할 입구가 없어요.
- Pterodactyl 할당(allocation) IP 는 `0.0.0.0`.
- `.env`: `SHIELD_HOME_IP=<집 공인 IP>` (점검이 집 IP 가 드러난 주소를 찾을 때 씀), `SHIELD_SYSTEM_PORTS=22/tcp,2022/tcp` (기본값: 손님 SSH 22, SFTP 2022. 게이트웨이 자신의 관리용 SSH 는 `gateway-setup.sh` 가 **2222** 로 옮겨요).
- 관리자 › Audefend: **권장 설정 적용** → **Tunnel 동기화** → **점검**.

## 7. 끝난 뒤 확인

1. 점검이 모두 초록.
2. 휴대폰 데이터로 `play.krl.kr` 접속 → 게임 안 `/ban-ip` 목록 · 콘솔 로그에 **내 진짜 IP** 가 보여야 해요 (게이트웨이 IP 가 아니라).
3. 게이트웨이 하나를 `systemctl stop aude-shield` → 1~2분 뒤 같은 주소로 다시 접속돼야 해요. 확인 후 다시 켜요.
4. `dig +short audest.kr dash.audest.kr join.audest.kr mail.audest.kr` 결과에 집 IP 가 없어야 해요.

## 예전 도메인 aude.kr 넘기기

도메인을 audest.kr 로 바꿨어요. 예전 링크 · 북마크가 끊기지 않게 aude.kr 은 남겨 두고 새 주소로 넘겨요.

1. Cloudflare › aude.kr › 규칙 › 리디렉션 규칙 › 만들기
2. 조건: 호스트 이름이 `aude.kr` 또는 `www.aude.kr` → 대상 `https://audest.kr` + 경로 유지, 상태 301
3. 하나 더: 호스트 이름이 `dash.aude.kr` → `https://dash.audest.kr` + 경로 유지, 301
4. 리디렉션 규칙은 DNS 레코드가 프록시(주황 구름)일 때만 동작해요. `aude.kr`, `www`, `dash` 레코드를 주황 구름으로 두세요 (가리키는 곳은 아무 IP 여도 돼요)
5. `join.aude.kr` 로 들어오던 마크 접속은 웹 리디렉션이 안 돼요. 당분간 `join.aude.kr` 도 `join.audest.kr` 와 같은 게이트웨이를 가리키게 두세요

Cloudflare 를 거치지 않고 Caddy 로 바로 받는 경우는 `deploy/Caddyfile` 의 aude.kr 블록이 같은 일을 해요.
