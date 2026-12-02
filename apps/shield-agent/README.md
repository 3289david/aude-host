# Aude Shield 에이전트

Cloudflare 무료 플랜이 지키지 못하는 것(TCP · UDP · 게임 · VPS)과 고객별 웹 규칙을 맡는 에이전트예요.

| 역할 | 설치 위치 | 하는 일 |
| --- | --- | --- |
| `gateway` | 게이트웨이 VPS 2대 (Ubuntu 24.04) | nftables: 자동 차단 · IP/나라 차단 · IP 당 새 연결 · 동시 연결 · UDP 패킷 한도 · SYN 이상 패킷 차단, WireGuard 로 집 서버에 넘기기, pps · 대역폭 · 연결 수 보고 |
| `web` | 집 서버 (cloudflared 옆) | Cloudflare Tunnel 뒤에서 호스트별 IP · 나라 · 분당 요청 수 규칙, WebSocket 포함 |

## 게이트웨이 설치 (VPS 마다)

```bash
apt install -y nftables wireguard nodejs npm
sysctl -w net.ipv4.ip_forward=1 net.netfilter.nf_conntrack_max=1048576
# WireGuard: 게이트웨이 ↔ 집 서버 (집 서버 주소가 SHIELD_ORIGIN_IP, 기본 10.66.0.1)
# 관리자 › Aude Shield › 게이트웨이 추가 에서 토큰을 받는다
git clone <repo> /opt/aude && cd /opt/aude && npm ci
cat >/etc/systemd/system/aude-shield.service <<'EOF'
[Unit]
Description=Aude Shield agent
After=network-online.target wg-quick@wg0.service
[Service]
Environment=SHIELD_CONTROL_URL=https://dash.aude.kr
Environment=SHIELD_TOKEN=ags_...
WorkingDirectory=/opt/aude/apps/shield-agent
ExecStart=/usr/bin/npx tsx src/index.ts
Restart=always
[Install]
WantedBy=multi-user.target
EOF
systemctl enable --now aude-shield
```

나라 차단을 쓰려면 `/etc/aude-shield/geoip/KR.txt` 처럼 나라별 IP 목록(CIDR 한 줄에 하나)을 넣어 두세요.

## 웹 Shield (집 서버)

같은 방법으로 설치하고 관리자 화면에서 역할을 `web` 으로 만든 토큰을 넣어요.
cloudflared 의 경로는 관리자 › Aude Shield › **Tunnel 동기화** 가 채워 줘요 (앱 → `http://localhost:8787`).

## 확인

```bash
SHIELD_DRY_RUN=true SHIELD_CONTROL_URL=... SHIELD_TOKEN=... npx tsx src/index.ts   # 적용 없이 규칙만 출력
npm test
```
