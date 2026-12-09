#!/usr/bin/env bash
# Audefend 집 서버(원본) 쪽 설정 (root 로 실행, 게이트웨이마다 한 번씩)
#
#   bash origin-setup.sh <번호> <게이트웨이 공인 IP> [게이트웨이 공개키]
#   예) bash origin-setup.sh 1 203.0.113.10 AbCd...=
#
# 하는 일
#   1) 게이트웨이마다 WireGuard 터널 wg-gwN (집 10.66.N.1 ↔ 게이트웨이 10.66.N.2). 집에서 먼저 연결한다.
#   2) 정책 라우팅: 터널 N 으로 들어온 연결의 답장은 반드시 터널 N 으로 돌려보낸다 (connmark).
#      그래서 게이트웨이가 출발지를 바꾸지 않아도 되고, 게임 서버 · 봇 · DB 가 진짜 접속자 IP 를 본다.
#   3) rp_filter 를 느슨하게: 터널로 들어온 손님 IP 를 버리지 않게
#
# 꼭 확인: Pterodactyl 할당(allocation) IP 가 0.0.0.0 이어야 터널 주소(10.66.N.1)로 들어온 연결을 받아요.
set -euo pipefail

N="${1:?번호(게이트웨이와 같은 번호)를 넣어 주세요}"
GW_PUBLIC="${2:?게이트웨이 공인 IP 를 넣어 주세요}"
GW_PUB="${3:-}"
[[ "$N" =~ ^[0-9]+$ ]] && (( N >= 1 && N <= 250 )) || { echo "번호는 1~250"; exit 1; }

IF="wg-gw$N"; ORIGIN_IP="10.66.$N.1"; TABLE=$((100 + N)); PRIO=$((1000 + N))

apt-get install -y -qq wireguard nftables >/dev/null

echo "== 커널 설정"
cat >/etc/sysctl.d/90-aude-origin.conf <<EOF
net.ipv4.ip_forward=1
net.ipv4.conf.all.rp_filter=2
net.ipv4.conf.default.rp_filter=2
net.ipv4.conf.all.src_valid_mark=1
EOF
sysctl -q --system

echo "== WireGuard $IF ($ORIGIN_IP → 게이트웨이 $GW_PUBLIC)"
umask 077
[[ -f /etc/wireguard/$IF.key ]] || wg genkey >/etc/wireguard/$IF.key
PRIV=$(cat /etc/wireguard/$IF.key); PUB=$(echo "$PRIV" | wg pubkey)
{
  echo "[Interface]"
  echo "Address = $ORIGIN_IP/24"
  echo "PrivateKey = $PRIV"
  echo "# 기본 경로는 바꾸지 않는다. 이 터널로 들어온 연결의 답장만 이 터널로"
  echo "Table = off"
  echo "PostUp = ip route replace default dev $IF table $TABLE; ip rule add fwmark $N table $TABLE priority $PRIO; sysctl -qw net.ipv4.conf.$IF.rp_filter=2"
  echo "PostDown = ip rule del fwmark $N table $TABLE priority $PRIO || true; ip route flush table $TABLE || true"
  if [[ -n "$GW_PUB" ]]; then
    echo; echo "[Peer]"
    echo "PublicKey = $GW_PUB"
    echo "Endpoint = $GW_PUBLIC:51820"
    echo "# 손님 IP 가 그대로 들어오므로 모든 주소를 받는다 (Table = off 라 경로는 안 바뀜)"
    echo "AllowedIPs = 0.0.0.0/0"
    echo "PersistentKeepalive = 25"
  fi
} >/etc/wireguard/$IF.conf
systemctl enable -q "wg-quick@$IF"
systemctl restart "wg-quick@$IF"

echo "== 답장 경로 (nftables: aude_origin)"
# MAIL=1 로 실행하면 이 터널로 나가는 메일(25 · 465 · 587)을 게이트웨이를 거쳐 보낸다 → 메일 헤더 · PTR 에 집 IP 가 안 나옴
if [[ "${MAIL:-0}" == "1" ]]; then echo "$N" >/etc/aude-origin.mail; fi
MAILN=$(cat /etc/aude-origin.mail 2>/dev/null || true)
# 지금 있는 모든 wg-gw* 터널로 규칙을 다시 만든다
RULES=""
for f in /etc/wireguard/wg-gw*.conf; do
  i=$(basename "$f" .conf); n=${i#wg-gw}
  RULES+="    iifname \"$i\" ct state new ct mark set $n"$'\n'
done
MAILRULE=""; MAILOUT=""
if [[ -n "$MAILN" && -f /etc/wireguard/wg-gw$MAILN.conf ]]; then
  MAILRULE="    iifname != \"wg-gw*\" tcp dport { 25, 465, 587 } ct state new ct mark set $MAILN"$'\n'
  MAILOUT="    tcp dport { 25, 465, 587 } ct state new ct mark set $MAILN"$'\n'
  echo "   메일은 게이트웨이 $MAILN 을 거쳐 나가요 (그 게이트웨이도 MAIL=1 로 설치해야 해요)"
fi
cat >/etc/aude-origin.nft <<EOF
#!/usr/sbin/nft -f
# Audefend: 터널 N 으로 들어온 연결 → ct mark N → 답장은 표 100+N (기본 경로 = 터널 N)
table inet aude_origin
delete table inet aude_origin
table inet aude_origin {
  chain pre {
    type filter hook prerouting priority mangle; policy accept;
$RULES$MAILRULE    # 컨테이너(도커)에서 나가는 답장: 터널에서 온 패킷 자체는 표시하지 않는다 (안으로 들어가야 하니까)
    iifname != "wg-gw*" ct mark != 0 meta mark set ct mark
  }
  chain out {
    type route hook output priority mangle; policy accept;
$MAILOUT    # 이 서버가 직접 받은 연결(호스트 네트워크)의 답장
    ct mark != 0 meta mark set ct mark
  }
}
EOF
nft -c -f /etc/aude-origin.nft
nft -f /etc/aude-origin.nft
cat >/etc/systemd/system/aude-origin.service <<'EOF'
[Unit]
Description=Audefend origin return routing
After=network-online.target docker.service
[Service]
Type=oneshot
ExecStart=/usr/sbin/nft -f /etc/aude-origin.nft
RemainAfterExit=yes
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q aude-origin

echo
echo "집 서버 쪽 터널 $N 준비 끝"
echo "  집 서버 공개키 : $PUB"
echo "  게이트웨이에서 : bash gateway-setup.sh $N <관리서버 URL> <토큰> $PUB"
[[ -n "$GW_PUB" ]] || echo "  (게이트웨이 공개키를 받으면 이 스크립트를 3번째 값과 함께 다시 실행하세요)"
echo "  확인          : wg show $IF   ·   ip rule | grep $TABLE   ·   ping -c1 10.66.$N.2"
