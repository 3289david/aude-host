#!/usr/bin/env bash
# Audest 한 대 설치 (Ubuntu 24.04, root)
#
#   sudo ADMIN_EMAIL=me@example.com bash deploy/install.sh
#
# 서버 한 대에 모두 깐다:
#   - 웹 (audest.kr · dash · accounts · domain · business · docs · api), 워커, S3 저장소, DB, 메일(보내기), SSH 게이트웨이
#   - 서버 만들기: Incus(LXC) + LXC 에이전트. 아주 작은 요금제(무료 봇 · 무료 VPS 256MB, VPS 512MB)
#   - Caddy (Cloudflare 뒤에서 HTTPS)
# 손님 SSH 는 22번(게이트웨이), 관리자 SSH 는 ADMIN_SSH_PORT(기본 2222)로 옮긴다.
#
# 설정 (환경변수, 모두 선택)
#   DOMAIN=audest.kr            서비스 도메인 (Cloudflare 에 있는 존)
#   ADMIN_EMAIL=...             관리자 이메일 (없으면 물어본다)
#   ADMIN_SSH_PORT=2222         관리자가 이 서버에 들어올 SSH 포트
#   POOL_GB=20                  손님 서버들이 쓸 디스크 (btrfs)
#   DEMO_MODE=true              데모: 맨 위 데모 띠, 인증 없이 가입 · 무료 서버, 체험 포인트, 실제 결제 막음, 검색 제외. 실제 운영은 false
#   CF_API_TOKEN                넣으면 DNS 레코드 · SSL 을 자동으로 맞춘다 (존 DNS · 설정 편집 권한)
#   CF_API_KEY, CF_API_EMAIL    토큰 대신 API 키(cfk_…)와 그 계정 이메일
#   CF_ZONE_ID                  비우면 DOMAIN 으로 찾는다
#   REPO_URL                    이 파일을 저장소 밖에서 실행할 때 받을 저장소
#   FULL=1                      디스코드 봇 · 대표번호 · 마크 실드도 켠다 (각자 키가 있어야 함)
set -euo pipefail

say()  { printf '\n\033[1;35m▶ %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '\n\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "root 로 실행해 주세요: sudo bash $0"
. /etc/os-release
[ "${ID:-}" = ubuntu ] && [ "${VERSION_ID:-}" = "24.04" ] || warn "Ubuntu 24.04 에 맞춘 스크립트예요. 지금은 ${PRETTY_NAME:-알 수 없음}."

DOMAIN="${DOMAIN:-audest.kr}"
ADMIN_SSH_PORT="${ADMIN_SSH_PORT:-2222}"
POOL_GB="${POOL_GB:-20}"
DEMO_MODE="${DEMO_MODE:-true}"
REPO_URL="${REPO_URL:-https://github.com/3289david/aude-host.git}"
if [ -z "${ADMIN_EMAIL:-}" ]; then
  [ -t 0 ] || die "ADMIN_EMAIL 을 넣어 주세요."
  read -rp "관리자 이메일: " ADMIN_EMAIL
fi
[[ "$ADMIN_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "이메일 형식이 아니에요: $ADMIN_EMAIL"
[[ "$ADMIN_SSH_PORT" =~ ^[0-9]+$ ]] && [ "$ADMIN_SSH_PORT" != 22 ] || die "ADMIN_SSH_PORT 는 22가 아닌 숫자여야 해요."

PUBLIC_IP="${PUBLIC_IP:-$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}')}"
[ -n "$PUBLIC_IP" ] || die "이 서버의 IP 를 찾지 못했어요. PUBLIC_IP=... 로 넣어 주세요."
rand() { head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$1"; }

# ───────── 1. 기본 패키지 · 스왑 ─────────
say "기본 패키지"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git jq rsync btrfs-progs build-essential python3 openssh-client
ok "설치했어요"

MEM_MB=$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)
SWAP_MB=$(awk '/SwapTotal/{print int($2/1024)}' /proc/meminfo)
if [ $((MEM_MB + SWAP_MB)) -lt 4096 ] && [ ! -f /swapfile ]; then
  say "메모리가 작아서 스왑 4GB 를 만들어요 (웹 빌드용)"
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  ok "스왑을 켰어요"
fi

# ───────── 2. Docker · Caddy · Node.js · Incus ─────────
install -m 0755 -d /etc/apt/keyrings
if ! command -v docker >/dev/null; then
  say "Docker"
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -y && apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  ok "Docker $(docker --version | awk '{print $3}' | tr -d ,)"
fi
if ! command -v caddy >/dev/null; then
  say "Caddy"
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /etc/apt/keyrings/caddy.gpg
  echo "deb [signed-by=/etc/apt/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" > /etc/apt/sources.list.d/caddy.list
  apt-get update -y && apt-get install -y caddy
  ok "Caddy 설치"
fi
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  say "Node.js 22 (LXC 에이전트용)"
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -y && apt-get install -y nodejs
  ok "Node.js $(node -v)"
fi
if ! command -v incus >/dev/null; then
  say "Incus (손님 서버)"
  apt-get install -y incus
fi
if ! incus storage show default >/dev/null 2>&1; then
  cat <<EOF | incus admin init --preseed
config: {}
networks:
- name: incusbr0
  type: bridge
  config: { ipv4.address: auto, ipv4.nat: "true", ipv6.address: none }
storage_pools:
- name: default
  driver: btrfs
  config: { size: ${POOL_GB}GiB }
profiles:
- name: default
  devices:
    root: { path: /, pool: default, type: disk }
    eth0: { name: eth0, network: incusbr0, type: nic }
EOF
  ok "Incus 준비 (디스크 ${POOL_GB}GB)"
fi

# Docker 가 FORWARD 를 막아서 손님 서버가 인터넷에 못 나가는 문제를 막는다
cat > /usr/local/sbin/aude-incus-forward <<'EOF'
#!/bin/sh
for d in "-i incusbr0" "-o incusbr0"; do
  iptables -C DOCKER-USER $d -j ACCEPT 2>/dev/null || iptables -I DOCKER-USER $d -j ACCEPT
done
EOF
chmod +x /usr/local/sbin/aude-incus-forward
cat > /etc/systemd/system/aude-incus-forward.service <<'EOF'
[Unit]
Description=Let Incus containers through Docker's forward rules
After=docker.service incus.service
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/aude-incus-forward
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload && systemctl enable --now aude-incus-forward >/dev/null
ok "손님 서버 인터넷 연결"

# ───────── 3. 소스와 설정 ─────────
say "소스"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." 2>/dev/null && pwd || true)"
if [ -n "$HERE" ] && [ -f "$HERE/package.json" ] && [ -f "$HERE/deploy/docker-compose.yml" ]; then
  APP_DIR="$HERE"
else
  APP_DIR=/opt/aude
  if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" pull --ff-only; else git clone "$REPO_URL" "$APP_DIR" || die "저장소를 받지 못했어요. 비공개라면 먼저 $APP_DIR 에 직접 받아 두고 다시 실행해 주세요."; fi
fi
ok "$APP_DIR"

ENV_FILE="$APP_DIR/.env"
setenv() { # setenv KEY VALUE : 있으면 바꾸고 없으면 붙인다
  local k="$1" v="$2"
  if grep -q "^${k}=" "$ENV_FILE"; then
    python3 - "$ENV_FILE" "$k" "$v" <<'PY'
import sys
p, k, v = sys.argv[1:4]
lines = open(p, encoding="utf8").read().split("\n")
lines = [f"{k}={v}" if l.startswith(k + "=") else l for l in lines]
open(p, "w", encoding="utf8").write("\n".join(lines))
PY
  else echo "${k}=${v}" >> "$ENV_FILE"; fi
}
getenv() { grep -m1 "^$1=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true; }

FIRST=0
if [ ! -f "$ENV_FILE" ]; then
  FIRST=1
  sed "s/audest\.kr/${DOMAIN//./\\.}/g" "$APP_DIR/.env.example" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi
PGPW="$(getenv POSTGRES_PASSWORD)"; [ -n "$PGPW" ] || PGPW="$(rand 32)"
ENCKEY="$(getenv ENCRYPTION_KEY)"; [ -n "$ENCKEY" ] || ENCKEY="$(rand 48)"
setenv POSTGRES_PASSWORD "$PGPW"
setenv DATABASE_URL "postgresql://aude:${PGPW}@db:5432/aude"
setenv ENCRYPTION_KEY "$ENCKEY"
setenv MARKETING_URL "https://${DOMAIN}"
setenv APP_URL "https://dash.${DOMAIN}"
setenv ACCOUNTS_URL "https://accounts.${DOMAIN}"
setenv DOMAIN_URL "https://domain.${DOMAIN}"
setenv BUSINESS_URL "https://business.${DOMAIN}"
setenv BUSINESS_DASH_URL "https://business-dash.${DOMAIN}"
setenv API_URL "https://api.${DOMAIN}"
setenv DOCS_URL "https://docs.${DOMAIN}"
setenv STATUS_URL "https://status.${DOMAIN}"
setenv S3_URL "https://s3.${DOMAIN}"
setenv STORAGE_DIR "/var/lib/aude/storage"
setenv SMTP_HOST "mail"
setenv SMTP_PORT "587"
setenv SMTP_SECURE "false"
setenv MAIL_DOMAIN "${DOMAIN}"
setenv MAIL_HOSTNAME "mail.${DOMAIN}"
setenv MAIL_FROM "Audest <noreply@${DOMAIN}>"
setenv SSH_HOST_KEY_PATH "/etc/aude/ssh_host_ed25519_key"
setenv SSH_GATEWAY_LISTEN_PORT "22"
setenv SSH_GATEWAY_HOST "ssh.${DOMAIN}"
setenv SSH_GATEWAY_PORT "22"
setenv DEFAULT_CONNECT_HOST "join.${DOMAIN}"
setenv DEMO_MODE "$DEMO_MODE"
[ -n "${CF_API_TOKEN:-}" ] && setenv CF_API_TOKEN "$CF_API_TOKEN"
# Cloudflare 키가 없으면 서버 자동 주소(name.mine.pub)는 끈다
[ -n "$(getenv CF_API_TOKEN)" ] || setenv AUTO_SUBDOMAIN_BASE "off"
ok "설정 파일 $ENV_FILE"

mkdir -p /etc/aude
[ -f /etc/aude/ssh_host_ed25519_key ] || ssh-keygen -q -t ed25519 -N '' -f /etc/aude/ssh_host_ed25519_key
chmod 644 /etc/aude/ssh_host_ed25519_key   # 게이트웨이 컨테이너가 읽는다 (/etc/aude 는 root 만 쓸 수 있다)

# ───────── 4. 관리자 SSH 를 ADMIN_SSH_PORT 로 (22번은 손님 SSH 게이트웨이) ─────────
say "관리자 SSH 를 ${ADMIN_SSH_PORT}번으로 옮겨요"
mkdir -p /etc/ssh/sshd_config.d /etc/systemd/system/ssh.socket.d
echo "Port ${ADMIN_SSH_PORT}" > /etc/ssh/sshd_config.d/10-aude-admin-port.conf
printf '[Socket]\nListenStream=\nListenStream=0.0.0.0:%s\nListenStream=[::]:%s\n' "$ADMIN_SSH_PORT" "$ADMIN_SSH_PORT" > /etc/systemd/system/ssh.socket.d/10-aude-admin-port.conf
command -v ufw >/dev/null && ufw status | grep -q active && ufw allow "${ADMIN_SSH_PORT}/tcp" >/dev/null
systemctl daemon-reload
systemctl restart ssh.socket 2>/dev/null || true
systemctl restart ssh 2>/dev/null || true
sleep 1
if ss -ltn "sport = :${ADMIN_SSH_PORT}" | grep -q LISTEN; then
  ok "관리자 SSH: ssh -p ${ADMIN_SSH_PORT} root@${PUBLIC_IP} (지금 접속은 끊기지 않아요)"
else
  rm -f /etc/ssh/sshd_config.d/10-aude-admin-port.conf /etc/systemd/system/ssh.socket.d/10-aude-admin-port.conf
  systemctl daemon-reload; systemctl restart ssh.socket 2>/dev/null || true; systemctl restart ssh 2>/dev/null || true
  die "관리자 SSH 를 ${ADMIN_SSH_PORT}번에 열지 못해서 되돌렸어요. 22번은 그대로예요."
fi

# ───────── 5. LXC 에이전트 ─────────
say "LXC 에이전트"
AGENT_DIR=/opt/aude-lxc-agent
mkdir -p "$AGENT_DIR" /var/lib/aude/backups
rsync -a --delete --exclude node_modules --exclude .env "$APP_DIR/apps/lxc-agent/" "$AGENT_DIR/"
(cd "$AGENT_DIR" && npm install --omit=dev --no-audit --no-fund >/dev/null)
AGENT_SECRET="$(grep -m1 '^AGENT_SECRET=' "$AGENT_DIR/.env" 2>/dev/null | cut -d= -f2- || true)"
[ -n "$AGENT_SECRET" ] || AGENT_SECRET="$(rand 48)"
cat > "$AGENT_DIR/.env" <<EOF
AGENT_SECRET=${AGENT_SECRET}
AGENT_PORT=8443
BACKUP_DIR=/var/lib/aude/backups
ALLOWED_ORIGIN=https://dash.${DOMAIN}
EOF
chmod 600 "$AGENT_DIR/.env"
install -m 644 "$APP_DIR/deploy/aude-lxc-agent.service" /etc/systemd/system/aude-lxc-agent.service
systemctl daemon-reload && systemctl enable aude-lxc-agent >/dev/null && systemctl restart aude-lxc-agent
ok "에이전트가 8443 에서 돌아요 (밖에서는 agent.${DOMAIN} 로)"

# ───────── 6. Caddy ─────────
say "Caddy"
python3 - "$APP_DIR/deploy/Caddyfile" "$DOMAIN" > /etc/caddy/Caddyfile <<'PY'
import re, sys
src, dom = sys.argv[1:3]
s = open(src, encoding="utf8").read()
# 예전 도메인으로 넘기는 블록은 이 설치와 상관없다
s = re.sub(r"\n# 예전 도메인.*?\ndash\.aude\.kr \{.*?\n\}\n", "\n", s, flags=re.S)
s = s.replace("audest.kr", dom)
s += f"""
# 손님 서버 콘솔 · 파일 (LXC 에이전트)
agent.{dom} {{
	tls internal
	reverse_proxy 127.0.0.1:8443
}}
"""
print(s)
PY
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || die "Caddy 설정이 잘못됐어요: caddy validate --config /etc/caddy/Caddyfile"
systemctl enable caddy >/dev/null && systemctl reload caddy 2>/dev/null || systemctl restart caddy
ok "80 · 443 을 받아요"

# ───────── 방화벽 (ufw 를 쓰고 있을 때만) ─────────
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  say "방화벽 (ufw)"
  ufw allow "${ADMIN_SSH_PORT}/tcp" >/dev/null; ufw allow 22/tcp >/dev/null
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
  ufw allow 20000:59999/tcp >/dev/null; ufw allow 20000:59999/udp >/dev/null   # 손님 서버 포트
  ufw allow in on incusbr0 >/dev/null; ufw route allow in on incusbr0 >/dev/null; ufw route allow out on incusbr0 >/dev/null
  ok "관리자 SSH · 손님 SSH · 웹 · 손님 서버 포트를 열었어요"
fi

# ───────── 7. 앱 (Docker) ─────────
say "앱 빌드 · 실행 (처음에는 10분쯤 걸려요)"
mkdir -p /var/lib/aude/storage
SERVICES="db mail web worker s3 ssh-gateway"
[ "${FULL:-0}" = 1 ] && SERVICES="$SERVICES bot voice mc-shield"
DC=(docker compose -p aude --project-directory "$APP_DIR/deploy" -f "$APP_DIR/deploy/docker-compose.yml" --env-file "$ENV_FILE")
"${DC[@]}" up -d --build $SERVICES
printf '  웹이 켜지기를 기다려요'
for i in $(seq 1 120); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: dash.${DOMAIN}" http://127.0.0.1:3000/ || true)
  case "$code" in 2*|3*) echo; ok "웹이 켜졌어요"; break ;; esac
  printf '.'; sleep 5
  [ "$i" = 120 ] && { echo; die "웹이 켜지지 않았어요: ${DC[*]} logs web"; }
done

# ───────── 8. 기본 데이터 ─────────
say "관리자 · 서버 위치 · 요금제"
ADMIN_PW_FILE=/root/.audest-admin-password
if [ -f "$ADMIN_PW_FILE" ]; then ADMIN_PW="$(cat "$ADMIN_PW_FILE")"; else ADMIN_PW="$(rand 16)"; echo "$ADMIN_PW" > "$ADMIN_PW_FILE"; chmod 600 "$ADMIN_PW_FILE"; fi
POOL_MB=$(( POOL_GB * 1024 * 9 / 10 ))
NODE_MEM=$(( MEM_MB * 6 / 10 ))
NODE_CPU=$(( $(nproc) * 100 ))
"${DC[@]}" exec -T \
  -e SEED_ADMIN_EMAIL="$ADMIN_EMAIL" -e SEED_ADMIN_PASSWORD="$ADMIN_PW" \
  -e SEED_AGENT_URL="https://agent.${DOMAIN}" -e SEED_AGENT_SECRET="$AGENT_SECRET" \
  -e SEED_PUBLIC_IP="$PUBLIC_IP" -e SEED_PUBLIC_HOST="join.${DOMAIN}" \
  -e SEED_NODE_MEMORY_MB="$NODE_MEM" -e SEED_NODE_DISK_MB="$POOL_MB" -e SEED_NODE_CPU_PERCENT="$NODE_CPU" \
  web npx tsx packages/core/setup-seed.mts
ok "넣었어요"

# ───────── 9. DNS · Cloudflare ─────────
# API 토큰(CF_API_TOKEN) 또는 API 키(CF_API_KEY + CF_API_EMAIL) 중 하나. 존 ID 는 DOMAIN 으로 찾는다
PROXIED="@ dash accounts domain business business-dash api docs status s3 agent"
DIRECT="ssh join mail"
CF_OK=0
if [ -n "${CF_API_TOKEN:-}" ] || { [ -n "${CF_API_KEY:-}" ] && [ -n "${CF_API_EMAIL:-}" ]; }; then
  say "Cloudflare (DNS · SSL)"
  cf() {
    if [ -n "${CF_API_TOKEN:-}" ]; then curl -fsS -H "Authorization: Bearer ${CF_API_TOKEN}" -H "Content-Type: application/json" "$@"
    else curl -fsS -H "X-Auth-Email: ${CF_API_EMAIL}" -H "X-Auth-Key: ${CF_API_KEY}" -H "Content-Type: application/json" "$@"; fi
  }
  API=https://api.cloudflare.com/client/v4
  [ -n "${CF_ZONE_ID:-}" ] || CF_ZONE_ID=$(cf "$API/zones?name=${DOMAIN}" | jq -r '.result[0].id // empty')
  [ -n "$CF_ZONE_ID" ] || die "Cloudflare 에서 ${DOMAIN} 존을 찾지 못했어요. 키와 권한을 확인해 주세요."
  put() { # put 이름 프록시여부 : 같은 이름의 A 레코드가 있으면 바꾸고 없으면 만든다
    local fq id body; [ "$1" = @ ] && fq="$DOMAIN" || fq="$1.$DOMAIN"
    id=$(cf "$API/zones/${CF_ZONE_ID}/dns_records?type=A&name=${fq}" | jq -r '.result[0].id // empty')
    body=$(jq -nc --arg n "$fq" --arg c "$PUBLIC_IP" --argjson p "$2" '{type:"A",name:$n,content:$c,proxied:$p,ttl:1,comment:"audest install"}')
    if [ -n "$id" ]; then cf -X PUT "$API/zones/${CF_ZONE_ID}/dns_records/${id}" -d "$body" >/dev/null
    else cf -X POST "$API/zones/${CF_ZONE_ID}/dns_records" -d "$body" >/dev/null; fi
    ok "$fq → $PUBLIC_IP ($([ "$2" = true ] && echo 프록시 || echo DNS만))"
  }
  for n in $PROXIED; do put "$n" true; done
  for n in $DIRECT; do put "$n" false; done
  # Caddy 가 만든 인증서를 쓰므로 '전체(Full)', http 로 오면 https 로
  cf -X PATCH "$API/zones/${CF_ZONE_ID}/settings/ssl" -d '{"value":"full"}' >/dev/null && ok "SSL 모드: 전체(Full)"
  cf -X PATCH "$API/zones/${CF_ZONE_ID}/settings/always_use_https" -d '{"value":"on"}' >/dev/null && ok "항상 HTTPS"
  cf -X PATCH "$API/zones/${CF_ZONE_ID}/settings/websockets" -d '{"value":"on"}' >/dev/null && ok "웹소켓 (콘솔)"
  setenv CF_ZONE_ID "$CF_ZONE_ID"
  CF_OK=1
fi

# ───────── 끝 ─────────
SUMMARY=/root/audest-install.txt
{
  echo "Audest 설치 정보 ($(date '+%F %T'))"
  echo
  echo "서비스      https://${DOMAIN}"
  echo "관리 화면   https://dash.${DOMAIN}"
  echo "관리자      ${ADMIN_EMAIL}"
  echo "비밀번호    ${ADMIN_PW}   (로그인 후 바꾸세요)"
  echo
  echo "관리자 SSH  ssh -p ${ADMIN_SSH_PORT} root@${PUBLIC_IP}"
  echo "손님 SSH    22번 (패널의 '명령어 받기')"
  echo "데모 모드   ${DEMO_MODE} (true 면 인증 없이 무료 서버를 만들어요)"
  echo
  if [ "$CF_OK" != 1 ]; then
    echo "Cloudflare 에 넣을 DNS (A 레코드, 값 ${PUBLIC_IP})"
    echo "  프록시 켬: $(echo $PROXIED | sed "s/@/${DOMAIN}/")"
    echo "  DNS만:    ${DIRECT}"
    echo "  SSL/TLS 모드: 전체(Full)"
    echo
  fi
  echo "앱 로그     ${DC[*]} logs -f web"
  echo "다시 설치   같은 명령을 다시 실행하면 업데이트돼요 (설정 · 데이터는 그대로)"
} > "$SUMMARY"
chmod 600 "$SUMMARY"
say "다 됐어요"
cat "$SUMMARY"
