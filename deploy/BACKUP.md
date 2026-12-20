# 백업을 다른 곳에도 보관하기 (Hetzner Storage Box)

서버 디스크가 고장 나면 같은 디스크에 있던 백업도 함께 사라져요. 그래서 백업을 Storage Box 에도 둬요.

| 무엇 | 어떻게 | 언제 |
| --- | --- | --- |
| 우리 DB (PostgreSQL) | 워커가 `pg_dump` 해서 올리고 14일 지난 것은 지워요 | 매일 4시 (BACKUP_HOUR) |
| S3 저장소 · 메일 · 플러그인 · DKIM 키 | 워커가 rsync 로 바뀐 것만 올려요 | DB 와 함께 |
| 손님 게임 서버 백업 (Wings) | 노드마다 cron 이 rsync 로 올려요 | 매일 5시 |

관리자 화면 **인프라 → 백업** 에서 기록을 보고 **지금 백업** 을 누를 수 있어요. 실패하면 디스코드 오류 로그 채널로 알려 줘요.

## 1. Storage Box 준비

1. Hetzner Robot → Storage Box → **설정** 에서 **SSH 지원** 을 켜요.
2. **스냅샷** 에서 자동 스냅샷을 매일, 14개 보관으로 켜요. 파일 폴더는 그대로 맞추기만 하니까 지난 모습은 스냅샷이 남겨요.
3. **하위 계정** 을 만들어요: 본 서버용 하나(`uXXXXX-sub1`, 폴더 `audest`), 게임 노드마다 하나씩(`uXXXXX-sub2` …, 폴더 `nodes`). 하나가 털려도 다른 백업은 못 지워요.

## 2. 본 서버 (워커)

```bash
sudo mkdir -p /etc/aude && sudo ssh-keygen -t ed25519 -N "" -f /etc/aude/storagebox_key
cat /etc/aude/storagebox_key.pub | ssh -p 23 uXXXXX-sub1@uXXXXX.your-storagebox.de install-ssh-key
```

`.env` 에 넣고 `docker compose up -d --build worker` 로 다시 띄워요.

```
STORAGEBOX_HOST=uXXXXX.your-storagebox.de
STORAGEBOX_USER=uXXXXX-sub1
STORAGEBOX_DIR=audest
```

관리자 화면에서 **지금 백업** 을 눌러 "끝남" 이 나오는지 확인해요.

## 3. 게임 노드

노드마다 한 번 실행하고, 나온 공개 키를 그 노드의 하위 계정에 넣어요.

```bash
sudo STORAGEBOX_HOST=uXXXXX.your-storagebox.de STORAGEBOX_USER=uXXXXX-sub2 bash scripts/node/install-storagebox-backup.sh
sudo /usr/local/bin/aude-storagebox-backup     # 한 번 돌려 보기
```

## 4. 되돌리기

DB:
```bash
rsync -e "ssh -p 23 -i /etc/aude/storagebox_key" uXXXXX-sub1@uXXXXX.your-storagebox.de:audest/db/aude-<날짜>.dump .
docker compose exec -T db pg_restore -U aude -d aude --clean --if-exists < aude-<날짜>.dump
```

파일 (예: S3 저장소):
```bash
rsync -a -e "ssh -p 23 -i /etc/aude/storagebox_key" uXXXXX-sub1@uXXXXX.your-storagebox.de:audest/files/storage/ /var/lib/docker/volumes/<프로젝트>_storage/_data/
```

어제보다 전 모습이 필요하면 Hetzner Robot 의 스냅샷에서 되돌려요.

## 5. 확인

- 한 달에 한 번은 DB 덤프 하나를 다른 컴퓨터에서 실제로 되돌려 봐요.
- 관리자 화면의 **마지막 성공** 이 하루 넘게 지나 있으면 원인을 봐요.
