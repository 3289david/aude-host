#!/usr/bin/env bash
# 게임 노드(Wings)의 손님 서버 백업을 매일 Storage Box 로 맞춰 올린다. 노드마다 한 번 실행한다.
#   sudo STORAGEBOX_HOST=uXXXXX.your-storagebox.de STORAGEBOX_USER=uXXXXX-sub1 bash install-storagebox-backup.sh
# 노드마다 Storage Box 하위 계정(sub-account)을 따로 쓰면, 노드가 털려도 다른 노드 백업은 지울 수 없다.
set -euo pipefail
: "${STORAGEBOX_HOST:?STORAGEBOX_HOST 를 넣어 주세요}" "${STORAGEBOX_USER:?STORAGEBOX_USER 를 넣어 주세요}"
PORT="${STORAGEBOX_PORT:-23}"
SRC="${WINGS_BACKUPS:-/var/lib/pterodactyl/backups}"
DEST="${STORAGEBOX_DIR:-nodes}/$(hostname -s)"
KEY=/etc/aude/storagebox_key
HOUR="${BACKUP_HOUR:-5}"

apt-get install -y rsync openssh-client >/dev/null
mkdir -p /etc/aude && chmod 700 /etc/aude
if [ ! -f "$KEY" ]; then
  ssh-keygen -t ed25519 -N "" -C "audest-$(hostname -s)" -f "$KEY" >/dev/null
  echo "새 키를 만들었어요. 아래 공개 키를 Storage Box(이 하위 계정)에 넣어 주세요:"
  echo "  cat $KEY.pub | ssh -p $PORT $STORAGEBOX_USER@$STORAGEBOX_HOST install-ssh-key"
  cat "$KEY.pub"
fi

cat > /usr/local/bin/aude-storagebox-backup <<SCRIPT
#!/usr/bin/env bash
set -euo pipefail
SSH="ssh -p $PORT -i $KEY -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/etc/aude/storagebox_known_hosts"
\$SSH $STORAGEBOX_USER@$STORAGEBOX_HOST mkdir -p $DEST
# 손님이 지운 백업은 여기서도 지운다. 지난 모습은 Storage Box 스냅샷이 남긴다
rsync -a --partial --delete -e "\$SSH" "$SRC/" "$STORAGEBOX_USER@$STORAGEBOX_HOST:$DEST/"
echo "\$(date -u +%FT%TZ) 노드 백업 완료"
SCRIPT
chmod +x /usr/local/bin/aude-storagebox-backup
echo "0 $HOUR * * * root /usr/local/bin/aude-storagebox-backup >> /var/log/aude-storagebox.log 2>&1" > /etc/cron.d/aude-storagebox-backup
echo "설치했어요. 매일 ${HOUR}시에 $SRC 를 $STORAGEBOX_HOST:$DEST 로 올려요."
echo "공개 키를 넣은 뒤 한 번 돌려 보세요: sudo /usr/local/bin/aude-storagebox-backup"
