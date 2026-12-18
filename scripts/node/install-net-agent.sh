#!/usr/bin/env bash
# Audest IPv6 에이전트 설치 (Ubuntu 22.04 / 24.04, root)
#   curl -fsSL <패널>/install/net-agent.sh 대신 이 파일을 노드에 복사해서 실행한다.
#   bash install-net-agent.sh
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
# BGP: 비워 두면 알리지 않는다. 상위 업체가 알려 준 값을 넣는다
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
