# 백업을 다른 곳에도 보관하기

서버 디스크가 고장 나면 같은 디스크에 있던 백업도 함께 사라져요. 그래서 백업을 **다른 저장소**(Cloudflare R2 같은 S3 호환 저장소)에도 둬요.
챙길 것은 두 가지예요: 손님 서버 백업(Pterodactyl), 우리 DB(PostgreSQL).

## 1. 저장소 만들기 (Cloudflare R2)

1. Cloudflare › R2 › 버킷 만들기: `audest-backups` (위치 자동)
2. R2 › API 토큰 관리 › 토큰 만들기: 권한 "개체 읽기 및 쓰기", 버킷 `audest-backups` 만
3. 나오는 **액세스 키 ID · 비밀 액세스 키 · 엔드포인트**(`https://<계정ID>.r2.cloudflarestorage.com`)를 적어 둬요.
4. 버킷 › 설정 › 개체 수명 주기: "30일 지난 개체 삭제" 규칙을 넣으면 용량이 끝없이 늘지 않아요.

## 2. 손님 서버 백업 (Pterodactyl)

Pterodactyl 은 백업을 S3 에 바로 올리는 기능이 있어요. 패널의 `.env` 에 넣고 패널을 다시 시작해요.

```
APP_BACKUP_DRIVER=s3
AWS_DEFAULT_REGION=auto
AWS_ACCESS_KEY_ID=<액세스 키 ID>
AWS_SECRET_ACCESS_KEY=<비밀 액세스 키>
AWS_BACKUPS_BUCKET=audest-backups
AWS_BACKUPS_PREFIX=servers/
AWS_ENDPOINT=https://<계정ID>.r2.cloudflarestorage.com
AWS_BACKUPS_USE_PATH_STYLE_ENDPOINT=true
```

- 이름은 패널 버전마다 조금 다를 수 있어요. 패널 폴더의 `config/backups.php` 에서 `env('…')` 이름을 확인하고 맞춰 주세요.
- 바꾼 뒤 서버 하나에서 백업을 만들어 보고, R2 버킷의 `servers/` 아래에 파일이 생기는지 확인해요.
- 예전에 노드(Wings) 디스크에 만든 백업은 그대로 노드에 남아요.

## 3. 우리 DB (PostgreSQL)

`deploy/backup-db.sh` 가 매일 `pg_dump` 로 받아서 R2 에 올리고, 14일 지난 것은 지워요.

```bash
# 집 서버에서 한 번
sudo apt install -y rclone
rclone config create r2 s3 provider Cloudflare access_key_id <액세스 키 ID> secret_access_key <비밀 액세스 키> endpoint https://<계정ID>.r2.cloudflarestorage.com
chmod +x /srv/aude-host/deploy/backup-db.sh
/srv/aude-host/deploy/backup-db.sh          # 한 번 돌려서 R2 에 파일이 생기는지 확인
crontab -e                                  # 30 4 * * * /srv/aude-host/deploy/backup-db.sh >> /var/log/aude-backup.log 2>&1
```

되돌리기: `rclone copy r2:audest-backups/db/aude-<날짜>.dump .` 후
`docker compose exec -T db pg_restore -U aude -d aude --clean --if-exists < aude-<날짜>.dump`

## 4. 확인

- 한 달에 한 번은 백업 하나를 실제로 되돌려 봐요. 되돌려 보지 않은 백업은 있는지 모르는 백업이에요.
- `/var/log/aude-backup.log` 에 "백업 완료" 가 매일 찍히는지 봐요.
