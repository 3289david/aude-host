# 우리 메일 서버 (보내기 전용)

`docker-compose.yml` 의 `mail` 이 Postfix + OpenDKIM 메일 서버입니다. 가입 인증, 비밀번호 찾기, 만료 알림, 거래명세서 · 현금영수증 · 세금계산서 메일이 모두 여기서 나갑니다.

- 앱(web · worker)은 `SMTP_HOST=mail`, `SMTP_PORT=587` 로 보냅니다. 계정은 필요 없습니다.
- 메일 서버 포트는 바깥에 열지 않습니다. 같은 도커 네트워크 안에서만 보낼 수 있어서 남이 스팸을 보내는 데 쓸 수 없습니다.
- 받는 메일(답장)은 처리하지 않습니다. 답장은 고객지원으로 안내합니다.

## 1. 서버에서 확인할 것

1. **바깥으로 25번 포트가 열려 있어야 합니다.** 많은 클라우드(AWS, GCP, 일부 국내 호스팅)는 기본으로 막혀 있으니 호스팅 업체에 해제를 요청하세요.
   ```sh
   nc -vz gmail-smtp-in.l.google.com 25
   ```
2. `.env` 에:
   ```
   SMTP_HOST=mail
   SMTP_PORT=587
   SMTP_USER=
   SMTP_PASS=
   MAIL_DOMAIN=audest.kr
   MAIL_HOSTNAME=mail.audest.kr
   MAIL_FROM=Audest Hosting <noreply@audest.kr>
   ```
3. 켜기: `docker compose up -d mail web worker`

## 2. DNS 레코드 (audest.kr)

`서버IP` 는 이 서버의 공인 IP 입니다.

| 종류 | 이름 | 값 |
|---|---|---|
| A | `mail` | `서버IP` |
| TXT | `@` | `v=spf1 ip4:서버IP -all` |
| TXT | `aude._domainkey` | 아래 3번에서 나온 값 |
| TXT | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:postmaster@audest.kr; adkim=s; aspf=s` |

- 이미 SPF(`v=spf1 …`)가 있다면 새로 만들지 말고 `ip4:서버IP` 만 끼워 넣으세요. SPF 레코드는 하나만 있어야 합니다.
- Cloudflare 를 쓰면 `mail` A 레코드는 **DNS only(회색 구름)** 로 두세요.

## 3. DKIM 키 (처음 켤 때 자동으로 만들어짐)

```sh
docker compose exec mail sh -c 'cat /etc/opendkim/keys/*.txt'
```

나온 내용 중 `p=` 로 시작하는 긴 값까지 포함한 `v=DKIM1; h=sha256; k=rsa; p=...` 를 한 줄로 이어서 `aude._domainkey` TXT 값으로 넣습니다. 키는 `dkim` 볼륨에 저장되므로 컨테이너를 다시 만들어도 바뀌지 않습니다.

## 4. 역방향 DNS (PTR)

호스팅 업체 관리 화면 또는 문의로 `서버IP → mail.audest.kr` PTR 을 설정하세요. 없으면 Gmail · 네이버가 스팸으로 보내기 쉽습니다.

## 5. 확인

- 관리자 화면 → 상태판(대시보드)의 **메일 테스트** 로 내 주소에 테스트 메일을 보냅니다.
- 받은 메일의 "원본 보기"에서 `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS` 를 확인하세요.
- 로그: `docker compose logs -f mail`
- 처음 며칠은 보내는 양을 천천히 늘리면 스팸함으로 덜 갑니다.
