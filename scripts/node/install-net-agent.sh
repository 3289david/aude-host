#!/usr/bin/env bash
# Audest IPv6 에이전트 설치 (Ubuntu 22.04 / 24.04, root)
#   집 서버(노드):          bash install-net-agent.sh
#   엣지(BGP 를 받는 VPS):  ROLE=edge bash install-net-agent.sh
#   길: 인터넷 ⇄ 엣지(BGP) ⇄ WireGuard ⇄ 집 서버 ⇄ 컨테이너
# 끝나면 /etc/aude/net.env 를 채우고: systemctl restart aude-net
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "root 로 실행해 주세요."; exit 1; }

apt-get update -y
apt-get install -y nftables wireguard-tools bird2 conntrack git curl ca-certificates
command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash -; apt-get install -y nodejs; }

mkdir -p /etc/aude /var/lib/aude /opt/aude
if [ ! -d /opt/aude/net-agent ]; then
  echo "에이전트 파일을 /opt/aude/net-agent 에 복사해 주세요 (apps/net-agent 폴더)."
fi
[ -d /opt/aude/net-agent ] && (cd /opt/aude/net-agent && npm install --omit=dev --no-audit --no-fund)

ROLE="${ROLE:-node}"
if [ ! -f /etc/aude/net.env ] && [ "$ROLE" = edge ]; then
cat > /etc/aude/net.env <<'CONF'
ROLE=edge
# 패널 주소와 엣지 정보 (관리자 → IPv6 → 엣지 추가 에서 나온 값)
PANEL_URL=https://dash.audest.kr
EDGE_ID=
AGENT_SECRET=
# 인터넷에 나가는 인터페이스
WAN_IF=eth0
# 집 서버들이 붙을 WireGuard 포트 (방화벽에서 UDP 로 열어 두세요)
WG_PORT=51821
# BGP: VPS 업체의 BGP 설정 화면에 나온 값
BGP_LOCAL_AS=
BGP_PEER_AS=
BGP_NEIGHBOR=
BGP_MULTIHOP=2
BGP_PASSWORD=
# 이 엣지의 공인 IPv6 (BGP 출발 주소)
BGP_SOURCE=
CONF
chmod 600 /etc/aude/net.env
fi

if [ ! -f /etc/aude/net.env ]; then
cat > /etc/aude/net.env <<'CONF'
# 패널 주소와 노드 정보 (관리자 → 노드 → IPv6 에이전트 키)
PANEL_URL=https://dash.audest.kr
NODE_ID=
AGENT_SECRET=
# 인터넷에 나가는 인터페이스
WAN_IF=eth0
# 어디서나 연결 (WireGuard). 사용자 설정 파일에 들어갈 이 노드의 주소
WG_PORT=51820
WG_ENDPOINT_HOST=
# BGP: 엣지를 쓰면 비워 둬요 (대역은 엣지가 알리고, 이 노드는 엣지와 자동으로 WireGuard 로 이어져요).
# 엣지 없이 이 노드가 직접 알릴 때만 상위 업체가 알려 준 값을 넣어요
BGP_LOCAL_AS=
BGP_PEER_AS=
BGP_NEIGHBOR=
BGP_MULTIHOP=2
BGP_PASSWORD=
# 이 노드의 IPv6 (BGP 출발 주소)
BGP_SOURCE=
CONF
chmod 600 /etc/aude/net.env
fi

# BIRD 기본 설정에 에이전트 파일을 넣는다
if [ -f /etc/bird/bird.conf ] && ! grep -q 'aude.conf' /etc/bird/bird.conf; then
  echo 'include "/etc/bird/aude.conf";' >> /etc/bird/bird.conf
fi
touch /etc/bird/aude.conf
grep -q '^router id' /etc/bird/bird.conf 2>/dev/null || sed -i "1i router id $(hostname -I | awk '{print $1}');" /etc/bird/bird.conf

# IPv6 전달 켜기 (다시 켜도 유지)
cat > /etc/sysctl.d/90-aude-ipv6.conf <<'CONF'
net.ipv6.conf.all.forwarding=1
net.ipv6.conf.default.forwarding=1
CONF
sysctl --system >/dev/null

cat > /etc/systemd/system/aude-net.service <<'CONF'
[Unit]
Description=Audest IPv6 agent
After=network-online.target docker.service
Wants=network-online.target

[Service]
EnvironmentFile=/etc/aude/net.env
WorkingDirectory=/opt/aude/net-agent
ExecStart=/usr/bin/npx tsx src/index.ts
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
CONF
systemctl daemon-reload
systemctl enable aude-net bird >/dev/null

if [ "$ROLE" = edge ]; then
cat <<'MSG'

엣지를 설치했어요. 남은 일:
 1) /etc/aude/net.env 에 EDGE_ID, AGENT_SECRET, BGP 값을 넣어요.
 2) WireGuard 포트(기본 51821/udp)를 방화벽에서 열어요.
 3) systemctl restart aude-net && journalctl -u aude-net -f
 4) 관리자 → IPv6 → 대역의 '알리기' 에서 이 엣지를 골라요. 집 서버들은 1~2분 안에 알아서 붙어요.
    확인: wg show aude-up · birdc show protocols
MSG
exit 0
fi

cat <<'MSG'

설치했어요. 남은 일:
 1) /etc/aude/net.env 를 채워요 (NODE_ID, AGENT_SECRET 는 관리자 화면 → IPv6 에서 복사).
 2) 도커(Wings)를 쓰는 노드는 컨테이너 망에 IPv6 를 켜요.
    /etc/docker/daemon.json:  {"ipv6": true, "ip6tables": true}
    /etc/pterodactyl/config.yml 의 docker.network.interfaces.v6.subnet 을
    관리자 화면에서 이 노드에 준 '컨테이너 망' /64 로, gateway 를 그 대역의 ::1 로 바꾸고
    docker network rm pterodactyl_nw 후 wings 를 다시 켜요.
 3) systemctl restart aude-net && journalctl -u aude-net -f
MSG
