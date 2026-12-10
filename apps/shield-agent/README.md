# Audefend 에이전트

Cloudflare 무료 플랜이 지키지 못하는 것(TCP · UDP · 게임 · VPS · DB)과 고객별 웹 규칙을 맡는 에이전트예요.

| 역할 | 설치 위치 | 하는 일 |
| --- | --- | --- |
| `gateway` | 게이트웨이 VPS 2대 이상 (Ubuntu 24.04) | nftables 로 자동 차단 · IP/나라 차단 · IP 당 새 연결 · 동시 연결 · UDP 패킷 한도, 마인크래프트(자바)는 이 안의 mc-shield 가 직접 받아 검사, WireGuard 로 집 서버에 넘기기 (출발지 IP 유지) |
| `web` | 집 서버 (cloudflared 옆) | Cloudflare Tunnel 뒤에서 호스트별 IP · 나라 · 분당 요청 수 규칙, 폭주 IP 자동 차단 (Cloudflare 에도 반영), WebSocket 포함 |

## 손님이 들어오는 길

```
게임 · 봇 · DB:  play.krl.kr ─CNAME→ join.audest.kr ─A→ 살아 있는 게이트웨이들 ─WireGuard→ 집 서버
웹:             shop.krl.kr ─CNAME(프록시)→ Cloudflare ─Tunnel→ 웹 Shield → 앱
```

- 모든 게이트웨이가 모든 서버의 규칙을 받아요. 어느 게이트웨이로 들어와도 똑같이 막고 넘겨요.
- worker 가 1분마다 `join.audest.kr`(SHIELD_EDGE_HOST) 의 A 레코드를 **살아 있는 게이트웨이 IP** 로 맞춰요 (TTL 60초). 하나가 죽으면 1~2분 안에 빠져요.
- 게이트웨이는 출발지 주소를 바꾸지 않아요. 집 서버의 정책 라우팅이 답장을 들어온 터널로 돌려보내서, 게임 서버 · 봇 · DB 가 **진짜 접속자 IP** 를 봐요.
- 마인크래프트(Paper · Purpur · Folia)는 mc-shield 가 PROXY protocol 로 진짜 IP 를 넘겨요. `paper-global.yml` 의 `proxy-protocol` 은 서버를 켜거나 다시 켤 때 자동으로 맞춰져요. Fabric · Forge 는 PROXY 를 몰라서 게이트웨이 IP 로 보여요.
- 예전 주소(집 IP 를 가리키던 A 레코드)는 worker 가 10분마다 조금씩 엣지 · 터널로 옮겨요. 관리자 › Audefend › **엣지 DNS 맞추기** 로 바로 옮길 수도 있어요.

## 설치 순서

1. **관리자 › Audefend › 게이트웨이 추가** 에서 게이트웨이마다 토큰(`ags_…`)을 받아요.
2. 게이트웨이 N 에서 (번호는 1, 2, …):
   ```bash
   curl -fsSLO https://raw.githubusercontent.com/3289david/aude-host/main/deploy/shield/gateway-setup.sh
   sudo SHIELD_LINK_MBPS=1000 bash gateway-setup.sh 1 https://dash.audest.kr ags_xxx
   ```
   마지막에 나오는 **게이트웨이 공개키** 를 적어 두세요.
3. 집 서버에서 (게이트웨이마다 같은 번호로):
   ```bash
   sudo bash deploy/shield/origin-setup.sh 1 <게이트웨이 공인 IP> <게이트웨이 공개키>
   ```
   나오는 **집 서버 공개키** 로 2번을 한 번 더 실행해요 (4번째 값).
4. 확인: 집 서버에서 `ping -c1 10.66.1.2`, 게이트웨이에서 `wg show` · `journalctl -u aude-shield -f`.
5. Pterodactyl 할당(allocation) IP 는 `0.0.0.0` 이어야 해요 (터널 주소로 들어온 연결을 받으려면).
6. `.env` 에 `CF_API_TOKEN` 과 (엣지 호스트가 다른 존이면) `CF_EDGE_ZONE_ID`, 웹을 위해 `CF_ACCOUNT_ID` · `CF_TUNNEL_ID` 를 넣어요.
   Cloudflare for SaaS 의 fallback origin 도 Tunnel 주소로 바꿔 두세요.

게이트웨이 VPS 는 **디도스 방어가 기본 포함된 곳**(예: OVH, Hetzner)으로 고르세요. 회선보다 큰 공격은 nftables 까지 오기 전에 회선이 차서,
그 회사의 방어가 걸러 줘야 해요. 회선이 80% 넘게 차면 관리자 로그에 경고가 남아요 (`SHIELD_LINK_MBPS`).

## 나라 차단

필요한 나라의 IP 목록을 하루에 한 번 자동으로 받아요 (`SHIELD_GEOIP_URL`, 기본 ipdeny.com). 받지 못하면 있던 파일을 그대로 써요.
IPv6 는 주소(AAAA)를 내지 않으므로 서비스 포트로 오는 IPv6 는 모두 버려요.

## 웹 Shield (집 서버)

같은 방법으로 설치하고 관리자 화면에서 역할을 `web` 으로 만든 토큰을 넣어요. `SHIELD_ORIGIN_IP` 는 필요 없어요.
cloudflared 의 경로는 관리자 › Audefend › **Tunnel 동기화** 가 채워 줘요 (앱 → `http://localhost:8787`).

## 확인

```bash
SHIELD_DRY_RUN=true SHIELD_CONTROL_URL=... SHIELD_TOKEN=... SHIELD_ORIGIN_IP=10.66.1.1 npx tsx src/index.ts   # 적용 없이 규칙만 출력
npm test
```
