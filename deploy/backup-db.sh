#!/usr/bin/env bash
# 우리 DB(PostgreSQL)를 매일 덤프해서 다른 곳(Cloudflare R2 같은 S3 호환 저장소)에 올린다. 14일 지난 것은 지운다.
# 필요한 것: docker compose 로 띄운 db, rclone (remote 이름은 아래 REMOTE). 자세한 설정은 deploy/BACKUP.md
# 크론 예: 30 4 * * * /srv/aude-host/deploy/backup-db.sh >> /var/log/aude-backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"
REMOTE="${BACKUP_REMOTE:-r2:audest-backups/db}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

docker compose exec -T db pg_dump -U aude -d aude --format=custom --no-owner > "$TMP/aude-$STAMP.dump"
# 덤프가 너무 작으면(빈 파일 등) 올리지 않고 실패로 끝낸다
[ "$(stat -c %s "$TMP/aude-$STAMP.dump")" -gt 10000 ] || { echo "덤프가 비정상적으로 작아요"; exit 1; }
rclone copy "$TMP/aude-$STAMP.dump" "$REMOTE/"
rclone delete --min-age "${KEEP_DAYS}d" "$REMOTE/"
echo "$(date -u +%FT%TZ) 백업 완료: aude-$STAMP.dump"
