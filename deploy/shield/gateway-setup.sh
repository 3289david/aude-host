#!/usr/bin/env bash
# Audefend 게이트웨이 설치 (Ubuntu 24.04, root 로 실행)
#
#   bash gateway-setup.sh <번호> <관리서버 URL> <에이전트 토큰> [집 서버 공개키]
#   예) bash gateway-setup.sh 1 https://dash.audest.kr ags_xxx
#
# ⚠ 이 서버의 관리용 SSH 는 2222 번으로 옮겨요 (22 번은 손님 SSH 용). 다음부터 ssh -p 2222 로 접속하세요.
#   옮기기 싫으면 ADMIN_SSH_PORT=22 bash gateway-setup.sh … (그러면 손님 SSH 는 이 게이트웨이를 거치지 않아요)
#
# 번호(N)는 게이트웨이마다 다르게 (1, 2, …). 터널 주소: 게이트웨이 10.66.N.2 ↔ 집 서버 10.66.N.1
# 처음엔 집 서버 공개키 없이 실행 → 출력된 "게이트웨이 공개키"를 집 서버 origin-setup.sh 에 넣고,
# 집 서버가 출력한 공개키를 넣어 이 스크립트를 한 번 더 실행하면 끝나요. (몇 번 다시 실행해도 괜찮아요)
set -euo pipefail

N="${1:?번호(1, 2, …)를 넣어 주세요}"
CONTROL="${2:?관리 서버 URL 을 넣어 주세요 (예: https://dash.audest.kr)}"
TOKEN="${3:?관리자 › Audefend 에서 받은 ags_ 토큰을 넣어 주세요}"
ORIGIN_PUB="${4:-}"
[[ "$N" =~ ^[0-9]+$ ]] && (( N >= 1 && N <= 250 )) || { echo "번호는 1~250"; exit 1; }
[[ "$TOKEN" == ags_* ]] || { echo "토큰은 ags_ 로 시작해야 해요"; exit 1; }

GW_IP="10.66.$N.2"; ORIGIN_IP="10.66.$N.1"
REPO="${AUDE_REPO:-https://github.com/3289david/aude-host.git}"

echo "== 패키지"
apt-get update -qq
apt-get install -y -qq nftables wireguard git curl ca-certificates >/dev/null
if ! node -v 2>/dev/null | grep -qE '^v(2[2-9]|[3-9][0-9])'; then
  # Ubuntu 기본 Node 는 18 이라 22 를 NodeSource 에서 설치
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi

echo "== 커널 설정"
cat >/etc/sysctl.d/90-aude-shield.conf <<EOF
net.ipv4.ip_forward=1
net.netfilter.nf_conntrack_max=1048576
net.ipv4.tcp_syncookies=1
net.ipv4.tcp_max_syn_backlog=65536
net.core.somaxconn=65535
net.core.netdev_max_backlog=250000
EOF
modprobe nf_conntrack || true
sysctl -q --system

echo "== WireGuard (wg0: $GW_IP ↔ 집 서버 $ORIGIN_IP)"
umask 077
[[ -f /etc/wireguard/wg0.key ]] || wg genkey >/etc/wireguard/wg0.key
PRIV=$(cat /etc/wireguard/wg0.key); PUB=$(echo "$PRIV" | wg pubkey)
{
  echo "[Interface]"
  echo "Address = $GW_IP/24"
  echo "ListenPort = 51820"
  echo "PrivateKey = $PRIV"
  if [[ -n "$ORIGIN_PUB" ]]; then
    echo; echo "[Peer]"
    echo "# 집 서버. 집 서버가 먼저 연결해 온다 (집은 IP 가 바뀔 수 있어서)"
    echo "PublicKey = $ORIGIN_PUB"
    echo "AllowedIPs = $ORIGIN_IP/32"
  fi
} >/etc/wireguard/wg0.conf
systemctl enable -q wg-quick@wg0
systemctl restart wg-quick@wg0

if [[ "${MAIL:-0}" == "1" ]]; then
  echo "== 메일 내보내기 (집 서버 메일 → 이 게이트웨이 IP 로)"
  # 에이전트가 만드는 표와 따로 둔다 (에이전트가 규칙을 바꿔도 지워지지 않게)
  cat >/etc/aude-mail.nft <<EOF
table ip aude_mail
delete table ip aude_mail
table ip aude_mail {
  chain post {
    type nat hook postrouting priority 100; policy accept;
    ip saddr $ORIGIN_IP tcp dport { 25, 465, 587 } oifname != "wg0" masquerade
  }
}
EOF
  nft -f /etc/aude-mail.nft
  cat >/etc/systemd/system/aude-mail.service <<'EOF'
[Unit]
Description=Audefend mail egress
After=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/sbin/nft -f /etc/aude-mail.nft
RemainAfterExit=yes
[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload; systemctl enable -q aude-mail
  echo "   이 VPS 회사가 25번 포트를 막아 두었으면 풀어 달라고 요청하고, 역방향 DNS(PTR)를 mail 주소로 설정하세요."
fi

ADMIN_SSH_PORT="${ADMIN_SSH_PORT:-2222}"
if [[ "$ADMIN_SSH_PORT" != "22" ]]; then
  echo "== 이 게이트웨이의 관리용 SSH → $ADMIN_SSH_PORT 번 (22 번은 손님 SSH 가 써요)"
  # 1) 22 와 새 포트를 둘 다 열어 확인한 뒤 2) 22 를 닫는다. 새 포트가 안 열리면 되돌린다
  mkdir -p /etc/ssh/sshd_config.d
  printf 'Port 22\nPort %s\n' "$ADMIN_SSH_PORT" >/etc/ssh/sshd_config.d/10-aude-port.conf
  command -v ufw >/dev/null && ufw status | grep -q active && ufw allow "$ADMIN_SSH_PORT/tcp" >/dev/null || true
  restart_ssh() { systemctl daemon-reload; systemctl restart ssh.socket 2>/dev/null || true; systemctl restart ssh 2>/dev/null || systemctl restart sshd; }
  restart_ssh; sleep 1
  if ss -ltnH "sport = :$ADMIN_SSH_PORT" | grep -q .; then
    printf 'Port %s\n' "$ADMIN_SSH_PORT" >/etc/ssh/sshd_config.d/10-aude-port.conf
    restart_ssh; sleep 1
    if ss -ltnH "sport = :$ADMIN_SSH_PORT" | grep -q .; then
      echo "   이제 이 게이트웨이 관리 접속은: ssh -p $ADMIN_SSH_PORT root@<이 서버 IP>"
      echo "   VPS 회사 방화벽(보안 그룹)을 쓰면 $ADMIN_SSH_PORT/tcp 를 열어 두세요."
    else
      printf 'Port 22\n' >/etc/ssh/sshd_config.d/10-aude-port.conf; restart_ssh
      echo "   ! $ADMIN_SSH_PORT 번으로 옮기지 못해서 22 번 그대로 둬요. 손님 SSH 는 이 게이트웨이를 거치지 않아요."
    fi
  else
    rm -f /etc/ssh/sshd_config.d/10-aude-port.conf; restart_ssh
    echo "   ! $ADMIN_SSH_PORT 번을 열지 못해서 22 번 그대로 둬요. 손님 SSH 는 이 게이트웨이를 거치지 않아요."
  fi
fi

echo "== 에이전트"
if [[ -d /opt/aude/.git ]]; then git -C /opt/aude pull -q; else git clone -q "$REPO" /opt/aude; fi
(cd /opt/aude && npm ci --silent --workspace @aude/shield-agent --include-workspace-root >/dev/null 2>&1 || npm ci --silent >/dev/null)
mkdir -p /etc/aude-shield/geoip
cat >/etc/aude-shield/agent.env <<EOF
SHIELD_CONTROL_URL=$CONTROL
SHIELD_TOKEN=$TOKEN
SHIELD_ORIGIN_IP=$ORIGIN_IP
SHIELD_LINK_MBPS=${SHIELD_LINK_MBPS:-1000}
EOF
chmod 600 /etc/aude-shield/agent.env
cat >/etc/systemd/system/aude-shield.service <<'EOF'
[Unit]
Description=Audefend agent
After=network-online.target wg-quick@wg0.service
Wants=network-online.target
[Service]
EnvironmentFile=/etc/aude-shield/agent.env
WorkingDirectory=/opt/aude/apps/shield-agent
ExecStart=/usr/bin/npx tsx src/index.ts
Restart=always
RestartSec=3
LimitNOFILE=1048576
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q aude-shield
systemctl restart aude-shield

echo
echo "게이트웨이 $N 준비 끝"
echo "  게이트웨이 공개키 : $PUB"
echo "  집 서버에서 실행  : bash origin-setup.sh $N $(curl -fsS4 https://api.ipify.org || echo '<이 서버 공인 IP>') $PUB"
[[ -n "$ORIGIN_PUB" ]] || echo "  (집 서버 공개키를 받으면 이 스크립트를 4번째 값과 함께 다시 실행하세요)"
echo "  상태 확인         : journalctl -u aude-shield -f   ·   wg show"
echo "  관리 접속         : ssh -p ${ADMIN_SSH_PORT} root@<이 서버 IP>"
