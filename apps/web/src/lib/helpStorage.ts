import { monthlyCost, GB, STORAGE_PRICE as P } from "@aude/core/s3/price";
import type { Doc } from "./help";

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const EXAMPLES = [5, 10, 50, 100, 500, 1000].map((g) => `| ${g.toLocaleString("ko-KR")}GB | ${g <= P.freeGb ? "무료" : won(monthlyCost(g * GB))} |`).join("\n");

/** 저장소 가이드. 가이드 목록(help.ts)에 합쳐진다 */
export const STORAGE_DOCS: Doc[] = [
  { slug: "storage", cat: "storage", minutes: 5, title: "저장소 시작하기", desc: "저장소를 만들고 첫 파일을 올려요.", body: `
저장소는 사진, 영상, 백업 같은 파일을 두는 곳이에요. AWS S3와 같은 방식이라 S3를 지원하는 프로그램과 코드를 주소만 바꿔서 쓸 수 있어요.

## 알아둘 말
| 말 | 뜻 |
|---|---|
| 저장소 (버킷) | 파일을 담는 가장 큰 단위예요. 이름은 모든 사용자 사이에서 하나뿐이에요. |
| 파일 이름 (키) | \`2026/12/photo.png\` 처럼 폴더까지 포함한 이름이에요. |
| 액세스 키 | 프로그램이 쓰는 아이디와 비밀번호예요. |

## 1. 저장소 만들기
[저장소](https://dash.audest.kr/storage)에서 '저장소 만들기'를 누르고 이름을 정해요.

- 영문 소문자, 숫자, \`-\`, \`.\` 으로 3자에서 63자까지 써요.
- 첫 글자와 마지막 글자는 영문이나 숫자여야 해요.
- 다른 사람이 쓰는 이름은 쓸 수 없고, 만든 뒤에는 이름을 바꿀 수 없어요.

## 2. 파일 올리기
저장소를 열고 파일을 끌어다 놓거나 '올리기'를 눌러요. 폴더째 올릴 수도 있어요. 큰 파일은 알아서 나눠 올리고, 잠깐 끊기면 다시 이어서 보내요.

같은 이름으로 올리면 전에 있던 파일은 바로 바뀌어요. 되돌릴 수 없으니 주의해 주세요.

## 3. 프로그램에 연결하기
[액세스 키](https://dash.audest.kr/storage/keys)에서 키를 만들고 아래 값을 프로그램에 넣어요.

| 항목 | 값 |
|---|---|
| 주소 (Endpoint) | \`https://s3.audest.kr\` |
| 지역 (Region) | \`auto\` |
| 주소 방식 | path style |
| 서명 | Signature V4 |

path style은 \`https://s3.audest.kr/저장소/파일\` 처럼 저장소 이름이 주소 뒤에 붙는 방식이에요. \`저장소.s3.audest.kr\` 형식은 쓸 수 없어요.

## 다음에 볼 것
- [프로그램으로 쓰기](/docs/storage-tools)
- [코드에서 쓰기](/docs/storage-sdk)
- [요금](/docs/storage-pricing)
` },

  { slug: "storage-pricing", cat: "storage", minutes: 3, title: "저장소 요금", desc: "1GB마다 얼마인지, 언제 내는지 알아봐요.", body: `
## 얼마인가요
| 항목 | 요금 |
|---|---|
| 저장 ${P.freeGb}GB까지 | 무료 |
| 그다음 저장 | 1GB에 한 달 ${P.perGb}원 |
| 받기 (트래픽) | 무료 |
| 올리기, 목록 같은 요청 | 무료 |

용량에는 제한이 없어요. 요금은 계정에 있는 모든 저장소를 더해서 계산해요.

## 예시
| 저장한 크기 | 한 달 요금 |
|---|---|
${EXAMPLES}

## 어떻게 계산하나요
1. 한 시간마다 저장된 크기를 재요.
2. 무료 ${P.freeGb}GB를 뺀 크기에 시간당 요금을 곱해 쌓아요. 한 달은 30일(720시간)로 계산해요.
3. 하루에 한 번, 쌓인 요금을 포인트로 내요. 1원이 안 되는 값은 다음 날로 넘겨요.

예를 들어 105GB를 하루만 두고 지우면 100GB × ${P.perGb}원 ÷ 30일, 약 ${Math.round((P.perGb * 100) / 30)}원이에요. 1GB는 1,073,741,824바이트예요.

나눠 올리다가 끝내지 않은 조각도 용량에 들어가요. 7일이 지나면 자동으로 지워져요.

## 포인트가 모자라면
> 파일을 지우지 않아요. 밀린 날부터 ${P.graceDays}일 동안은 평소처럼 쓸 수 있어요.

- 밀리기 시작하면 메일로 알려 드려요.
- ${P.graceDays}일이 지나면 새 파일만 올릴 수 없어요. 받기, 목록, 지우기는 계속 돼요.
- [포인트](https://dash.audest.kr/points)를 충전하면 바로 다시 올릴 수 있어요.

카드에서 자동으로 빠져나가지 않아요. 충전한 포인트 안에서만 내요.

## 요금을 줄이려면
- 저장소 설정에서 [자동 삭제](/docs/storage-backup)를 켜면 오래된 파일을 알아서 지워요.
- 로그와 백업은 압축해서 올려요.
` },

  { slug: "storage-keys", cat: "storage", minutes: 4, title: "액세스 키와 권한", desc: "키를 만들고 안전하게 써요.", body: `
## 키 만들기
[액세스 키](https://dash.audest.kr/storage/keys)에서 '키 만들기'를 눌러요. 비밀 키는 만들 때 한 번만 보여요. 잃어버렸다면 지우고 새로 만들어요. 키는 계정마다 20개까지 만들 수 있어요.

## 권한 고르기
| 설정 | 할 수 있는 일 |
|---|---|
| 읽기 · 쓰기 | 올리기, 받기, 목록, 지우기, 저장소 설정 |
| 읽기만 | 받기, 목록 |
| 저장소 고르기 | 고른 저장소에만 쓸 수 있어요. 이 키로는 새 저장소를 만들 수 없어요. |

백업 프로그램에는 백업 저장소만, 사이트에는 사진 저장소만 허용한 키를 따로 만들어 주세요. 키 하나가 새어 나가도 다른 파일은 안전해요.

## 안전하게 보관하기
- 비밀 키를 GitHub에 올리거나 웹 페이지의 JavaScript에 넣지 마세요.
- 서버에서는 환경 변수로 넣어요.

\`\`\`bash
AWS_ACCESS_KEY_ID=액세스_키
AWS_SECRET_ACCESS_KEY=비밀_키
AWS_ENDPOINT_URL=https://s3.audest.kr
AWS_REGION=auto
\`\`\`

브라우저나 앱에서 직접 올려야 한다면 키 대신 [미리 서명한 주소](/docs/storage-links)를 써요.

## 키가 새어 나갔다면
1. 새 키를 만들어요.
2. 프로그램의 키를 새것으로 바꿔요.
3. 옛 키를 지워요. 지우는 즉시 쓸 수 없고, 그 키로 만든 공유 링크도 열리지 않아요.

키 목록에서 마지막으로 쓴 때를 볼 수 있어요.
` },

  { slug: "storage-tools", cat: "storage", minutes: 6, title: "프로그램으로 쓰기", desc: "AWS CLI, rclone, Cyberduck 같은 도구를 연결해요.", body: `
\`액세스_키\`, \`비밀_키\`, \`my-files\` 는 내 것으로 바꿔 주세요.

## AWS CLI
버전 2.13 이상을 설치한 뒤 한 번만 설정해요.

\`\`\`bash
aws configure set aws_access_key_id 액세스_키
aws configure set aws_secret_access_key 비밀_키
aws configure set region auto
aws configure set endpoint_url https://s3.audest.kr
\`\`\`

자주 쓰는 명령이에요.

\`\`\`bash
# 저장소 만들기, 목록 보기
aws s3 mb s3://my-files
aws s3 ls
aws s3 ls s3://my-files/ --recursive --human-readable --summarize

# 올리기, 받기
aws s3 cp photo.png s3://my-files/2026/photo.png
aws s3 cp s3://my-files/2026/photo.png ./photo.png

# 폴더 맞추기 (--delete 는 없어진 파일도 지워요)
aws s3 sync ./public s3://my-files/public --delete

# 하루 동안 열리는 링크
aws s3 presign s3://my-files/2026/photo.png --expires-in 86400

# 지우기
aws s3 rm s3://my-files/2026/photo.png
aws s3 rm s3://my-files/old/ --recursive
\`\`\`

AWS도 같이 쓰고 있다면 \`--profile audest\` 를 붙여 설정을 나눠요.

## rclone
\`rclone config file\` 이 알려 주는 파일에 아래 내용을 넣어요.

\`\`\`ini
[audest]
type = s3
provider = Other
endpoint = https://s3.audest.kr
region = auto
force_path_style = true
access_key_id = 액세스_키
secret_access_key = 비밀_키
\`\`\`

\`\`\`bash
rclone copy ./files audest:my-files --progress
rclone sync ./files audest:my-files
rclone mount audest:my-files X: --vfs-cache-mode writes
\`\`\`

\`mount\` 를 쓰면 저장소를 내 컴퓨터의 드라이브처럼 쓸 수 있어요. Windows는 WinFsp를 먼저 설치해야 해요.

## Cyberduck
1. '새 연결'에서 'Amazon S3'를 골라요. path style을 쓰는 프로필이 필요하면 'S3 (Path Style)' 프로필을 설치해요.
2. 서버에 \`s3.audest.kr\`, 포트에 \`443\` 을 넣어요.
3. 액세스 키와 비밀 키를 넣고 연결해요.

## 그 밖의 프로그램
S3 호환 저장소를 지원하면 대부분 연결돼요. 설정에서 아래 이름을 찾아보세요.

| 설정 이름 | 넣을 값 |
|---|---|
| Endpoint, 서버, 호스트 | \`https://s3.audest.kr\` |
| Region | \`auto\` (비워 둘 수 없으면 \`us-east-1\`) |
| Path style, Force path style | 켜기 |
| SSL, HTTPS | 켜기 |
` },

  { slug: "storage-sdk", cat: "storage", minutes: 7, title: "코드에서 쓰기", desc: "JavaScript, Python, Go, PHP, Java 예제예요.", body: `
AWS의 공식 라이브러리를 그대로 써요. 바꿀 것은 주소, 지역, path style 세 가지예요.

## JavaScript
\`\`\`bash
npm install @aws-sdk/client-s3 @aws-sdk/lib-storage
\`\`\`

\`\`\`js
import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } from "@aws-sdk/client-s3";

const s3 = new S3Client({
  endpoint: "https://s3.audest.kr",
  region: "auto",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

// 올리기
await s3.send(new PutObjectCommand({ Bucket: "my-files", Key: "hello.txt", Body: "안녕하세요", ContentType: "text/plain; charset=utf-8" }));

// 받기
const file = await s3.send(new GetObjectCommand({ Bucket: "my-files", Key: "hello.txt" }));
console.log(await file.Body.transformToString());

// 목록 (한 번에 1,000개까지)
let token;
do {
  const page = await s3.send(new ListObjectsV2Command({ Bucket: "my-files", ContinuationToken: token }));
  for (const f of page.Contents ?? []) console.log(f.Key, f.Size);
  token = page.NextContinuationToken;
} while (token);

// 지우기
await s3.send(new DeleteObjectCommand({ Bucket: "my-files", Key: "hello.txt" }));
\`\`\`

## Python
\`\`\`bash
pip install boto3
\`\`\`

\`\`\`python
import boto3
from botocore.config import Config

s3 = boto3.client(
    "s3",
    endpoint_url="https://s3.audest.kr",
    region_name="auto",
    aws_access_key_id="액세스_키",
    aws_secret_access_key="비밀_키",
    config=Config(s3={"addressing_style": "path"}),
)

s3.upload_file("photo.png", "my-files", "photo.png", ExtraArgs={"ContentType": "image/png"})
s3.download_file("my-files", "photo.png", "copy.png")

for page in s3.get_paginator("list_objects_v2").paginate(Bucket="my-files"):
    for f in page.get("Contents", []):
        print(f["Key"], f["Size"])
\`\`\`

\`upload_file\` 은 큰 파일을 알아서 나눠 올려요.

## Go
\`\`\`go
cfg, _ := config.LoadDefaultConfig(ctx,
	config.WithRegion("auto"),
	config.WithCredentialsProvider(credentials.NewStaticCredentialsProvider("액세스_키", "비밀_키", "")),
)
client := s3.NewFromConfig(cfg, func(o *s3.Options) {
	o.BaseEndpoint = aws.String("https://s3.audest.kr")
	o.UsePathStyle = true
})
_, err := client.PutObject(ctx, &s3.PutObjectInput{
	Bucket: aws.String("my-files"),
	Key:    aws.String("hello.txt"),
	Body:   strings.NewReader("안녕하세요"),
})
\`\`\`

## PHP
\`\`\`php
$s3 = new Aws\\S3\\S3Client([
    'version' => 'latest',
    'region' => 'auto',
    'endpoint' => 'https://s3.audest.kr',
    'use_path_style_endpoint' => true,
    'credentials' => ['key' => '액세스_키', 'secret' => '비밀_키'],
]);
$s3->putObject(['Bucket' => 'my-files', 'Key' => 'hello.txt', 'Body' => '안녕하세요']);
\`\`\`

Laravel은 \`.env\` 에 \`AWS_ENDPOINT=https://s3.audest.kr\`, \`AWS_DEFAULT_REGION=auto\`, \`AWS_USE_PATH_STYLE_ENDPOINT=true\` 를 넣어요.

## Java
\`\`\`java
S3Client s3 = S3Client.builder()
    .endpointOverride(URI.create("https://s3.audest.kr"))
    .region(Region.of("auto"))
    .forcePathStyle(true)
    .credentialsProvider(StaticCredentialsProvider.create(
        AwsBasicCredentials.create("액세스_키", "비밀_키")))
    .build();
s3.putObject(b -> b.bucket("my-files").key("hello.txt"), RequestBody.fromString("안녕하세요"));
\`\`\`

## 파일에 정보 붙이기
\`Metadata\` 에 넣은 값은 \`x-amz-meta-\` 헤더로 저장돼요. 합쳐서 4KB까지 쓸 수 있어요. \`ContentType\`, \`CacheControl\`, \`ContentDisposition\`, \`ContentEncoding\`, \`ContentLanguage\`, \`Expires\` 도 같이 저장돼서 받을 때 그대로 나와요.

## 덮어쓰지 않고 올리기
\`IfNoneMatch: "*"\` 를 넣으면 같은 이름의 파일이 있을 때 \`PreconditionFailed\` 오류가 나고 원래 파일이 그대로 남아요.
` },

  { slug: "storage-large", cat: "storage", minutes: 5, title: "큰 파일 올리고 받기", desc: "나눠 올리기와 이어 받기를 알아봐요.", body: `
## 나눠 올리기
저장 용량에는 제한이 없어요. 100MB가 넘는 파일은 조각으로 나눠 올려요. AWS CLI, rclone, 콘솔은 알아서 나눠 주니 따로 할 일이 없어요.

| 항목 | 값 |
|---|---|
| 한 번에 보내는 크기 | 100MB까지 |
| 조각 크기 | 5MB에서 100MB (마지막 조각은 더 작아도 돼요) |
| 조각 개수 | 10,000개까지 |

조각을 100MB로 하면 파일 하나를 약 976GB까지 올릴 수 있어요.

## AWS CLI 조각 크기 바꾸기
80GB가 넘는 파일은 조각을 키워 주세요.

\`\`\`bash
aws configure set s3.multipart_chunksize 64MB
aws configure set s3.max_concurrent_requests 8
\`\`\`

## JavaScript
\`\`\`js
import { Upload } from "@aws-sdk/lib-storage";
import { createReadStream } from "node:fs";

const up = new Upload({
  client: s3,
  params: { Bucket: "my-files", Key: "video.mp4", Body: createReadStream("video.mp4") },
  partSize: 32 * 1024 * 1024,
  queueSize: 4,
});
up.on("httpUploadProgress", (p) => console.log(p.loaded));
await up.done();
\`\`\`

## 직접 나눠 올리기
1. \`CreateMultipartUpload\` 로 업로드 번호를 받아요.
2. \`UploadPart\` 로 조각을 올리고 돌려받은 ETag를 적어 둬요. 순서 없이, 여러 개를 함께 올려도 돼요.
3. \`CompleteMultipartUpload\` 에 번호 순서대로 ETag를 보내면 파일 하나로 합쳐져요.

중간에 끊기면 \`ListParts\` 로 올라간 조각을 보고 나머지만 보내요. 그만두려면 \`AbortMultipartUpload\` 를 불러요. 끝내지 않은 조각은 용량에 들어가고 7일 뒤에 지워져요.

\`\`\`bash
# 끝내지 않은 업로드 보기
aws s3api list-multipart-uploads --bucket my-files
\`\`\`

## 이어 받기
\`Range\` 를 지원해서 끊긴 곳부터 받을 수 있어요.

\`\`\`bash
curl -C - -O "공유 링크"
aws s3api get-object --bucket my-files --key video.mp4 --range bytes=0-1048575 first.bin
\`\`\`

## 파일이 그대로인지 확인하기
한 번에 올린 파일의 ETag는 파일의 MD5예요. 나눠 올린 파일은 \`값-조각수\` 모양이라 MD5와 달라요. \`Content-MD5\` 를 같이 보내면 받은 내용이 다를 때 저장하지 않고 \`BadDigest\` 오류를 돌려줘요.
` },

  { slug: "storage-links", cat: "storage", minutes: 5, title: "공유 링크와 브라우저에서 올리기", desc: "키를 보여 주지 않고 파일을 주고받아요.", body: `
## 콘솔에서 공유하기
파일을 누르고 1시간, 하루, 7일 중에서 골라요. 시간이 지나면 열리지 않아요. 파일을 지우면 링크도 바로 멈춰요.

## 코드에서 링크 만들기
최대 7일까지 만들 수 있어요.

\`\`\`js
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

// 받는 링크. 받을 때의 파일 이름도 정할 수 있어요.
const down = await getSignedUrl(s3, new GetObjectCommand({
  Bucket: "my-files",
  Key: "report.pdf",
  ResponseContentDisposition: 'attachment; filename="report.pdf"',
}), { expiresIn: 3600 });

// 올리는 링크
const up = await getSignedUrl(s3, new PutObjectCommand({ Bucket: "my-files", Key: "uploads/1.png" }), { expiresIn: 600 });
\`\`\`

## 브라우저에서 바로 올리기
사용자의 파일이 내 서버를 거치지 않아서 빠르고 가벼워요.

1. 저장소 설정의 '다른 사이트에서 쓰기'에 내 사이트 주소를 넣어요. 예: \`https://example.com\`
2. 서버에서 올리는 링크를 만들어 브라우저에 줘요.
3. 브라우저가 그 링크로 파일을 보내요.

\`\`\`js
await fetch(up, { method: "PUT", body: file });
\`\`\`

> 링크를 가진 사람은 누구나 쓸 수 있어요. 로그인한 사람에게만 주고, 시간을 짧게 해 주세요. 파일 이름은 서버가 정해야 다른 파일을 덮어쓰지 않아요.

## CORS를 코드로 설정하기
\`\`\`bash
aws s3api put-bucket-cors --bucket my-files --cors-configuration '{
  "CORSRules": [{
    "AllowedOrigins": ["https://example.com"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["*"]
  }]
}'
\`\`\`

규칙은 20개까지 넣을 수 있어요. \`https://*.example.com\` 처럼 \`*\` 도 쓸 수 있어요.

## 안 될 때
| 증상 | 확인할 것 |
|---|---|
| CORS 오류 | 설정에 넣은 주소가 \`https://\` 부터 똑같은지 봐요. 끝에 \`/\` 는 빼요. |
| \`Request has expired\` | 링크의 시간이 지났어요. 새로 만들어요. |
| \`SignatureDoesNotMatch\` | 링크를 고치지 않았는지, 만들 때와 같은 방식(GET, PUT)으로 부르는지 봐요. |
` },

  { slug: "storage-public", cat: "storage", minutes: 4, title: "사진을 공개하고 사이트에 넣기", desc: "누구나 볼 수 있는 파일 주소를 만들어요.", body: `
## 저장소 공개하기
저장소 설정에서 '누구나 링크로 보기'를 켜요. 코드로도 켤 수 있어요.

\`\`\`bash
aws s3api put-bucket-acl --bucket my-files --acl public-read
aws s3api put-bucket-acl --bucket my-files --acl private
\`\`\`

주소는 \`https://s3.audest.kr/저장소/파일\` 이에요.

\`\`\`html
<img src="https://s3.audest.kr/my-files/photo.webp" alt="" />
\`\`\`

> 공개는 저장소 전체에 적용돼요. 공개할 파일과 숨길 파일은 저장소를 나눠 주세요. 파일 목록은 공개되지 않아요.

## 바로 열리는 파일
| 종류 | 열었을 때 |
|---|---|
| 사진(PNG, JPEG, GIF, WebP, AVIF), 영상, 소리, 글꼴, PDF | 바로 보여요 |
| CSS, JavaScript, JSON, 글자 파일 | 바로 보여요 |
| HTML, SVG | 안전을 위해 내려받아져요 |

HTML로 된 사이트를 열고 싶다면 [내 도메인에 사이트 올리기](/docs/storage-sites)를 보세요.

## 더 빠르게 보여 주기
따로 정하지 않으면 브라우저가 5분 동안 기억해요. 이름이 바뀌지 않는 파일은 길게 잡아 주세요.

\`\`\`bash
aws s3 cp logo.png s3://my-files/logo.png --cache-control "public, max-age=31536000, immutable"
\`\`\`

파일을 바꿀 때는 \`logo-2.png\` 처럼 이름을 바꿔 올리면 바로 새 파일이 보여요.
` },

  { slug: "storage-sites", cat: "storage", minutes: 4, title: "저장소로 사이트 열기", desc: "올린 파일을 내 도메인으로 보여 줘요.", body: `
## 준비하기
1. [도메인](https://domain.audest.kr/domains)을 사거나 가진 도메인을 연결해요. 네임서버 연결이 끝나야 해요.
2. 저장소를 만들고 \`index.html\` 을 올려요.

## 연결하기
[저장소](https://dash.audest.kr/storage)에서 '내 도메인으로 열기'를 누르고 '사이트 만들기'를 골라요.

| 항목 | 뜻 |
|---|---|
| 앞에 붙일 이름 | \`www\`, \`blog\` 처럼 적어요. 비우면 도메인 그대로 열려요. |
| 폴더 | 저장소의 한 폴더만 열 때 적어요. |
| 모든 주소를 index.html로 | React, Vue처럼 주소를 화면에서 바꾸는 사이트에서 켜요. |

DNS 레코드와 HTTPS 인증서는 자동으로 만들어져요. 몇 분 안에 열려요.

> 고른 저장소나 폴더의 파일은 누구나 볼 수 있어요. 숨길 파일은 다른 저장소에 두세요.

## 주소와 파일
| 주소 | 여는 파일 |
|---|---|
| \`/\` | \`index.html\` |
| \`/about\` | \`about\`, 없으면 \`about.html\` |
| \`/docs/\` | \`docs/index.html\` |
| 없는 주소 | \`404.html\` |

## 새로 올리기
\`\`\`bash
npm run build
aws s3 sync ./dist s3://my-site --delete
\`\`\`

HTML은 올리면 바로 바뀌고, 사진과 스타일은 5분까지 예전 것이 보일 수 있어요. 바로 바꾸려면 도메인 화면에서 '캐시 비우기'를 눌러요.

## 안 될 때
- **이미 DNS 레코드가 있다고 나와요**: 도메인의 DNS 메뉴에서 같은 이름의 A, AAAA, CNAME 레코드를 지우고 다시 연결해요.
- **화면이 비어 보여요**: 저장소의 맨 위에 \`index.html\` 이 있는지 봐요. 폴더 안에 있다면 '폴더'에 그 이름을 적어요.
` },

  { slug: "storage-backup", cat: "storage", minutes: 5, title: "백업하고 자동으로 지우기", desc: "매일 백업하고 오래된 파일을 정리해요.", body: `
## 오래된 파일 자동으로 지우기
저장소 설정의 '자동 삭제'에 날수를 넣어요. 올린 지 그만큼 지난 파일을 하루에 몇 번씩 찾아 지워요. 저장소 전체에 적용되니 백업용 저장소를 따로 만들어 주세요.

\`\`\`bash
aws s3api put-bucket-lifecycle-configuration --bucket my-backup --lifecycle-configuration '{
  "Rules": [{ "ID": "expire", "Status": "Enabled", "Filter": {}, "Expiration": { "Days": 30 } }]
}'
\`\`\`

규칙은 저장소마다 하나이고 1일에서 3,650일까지 정할 수 있어요. 폴더마다 다르게 하거나 다른 등급으로 옮기는 규칙은 쓸 수 없어요.

## 리눅스 서버 매일 백업하기
\`/root/backup.sh\` 로 저장해요.

\`\`\`bash
#!/bin/bash
set -euo pipefail
name="data-$(date +%F).tar.gz"
tar -czf - /srv/data | aws s3 cp - "s3://my-backup/$name"
\`\`\`

\`chmod +x /root/backup.sh\` 를 한 뒤 \`crontab -e\` 에 넣어요. 매일 새벽 4시에 돌아요.

\`\`\`bash
0 4 * * * /root/backup.sh >> /var/log/backup.log 2>&1
\`\`\`

100GB가 넘는 내용을 이렇게 흘려보낼 때는 \`--expected-size 200000000000\` 처럼 예상 크기를 붙여 주세요.

## 데이터베이스 백업하기
\`\`\`bash
mysqldump --single-transaction 내DB | gzip | aws s3 cp - "s3://my-backup/db-$(date +%F).sql.gz"
pg_dump 내DB | gzip | aws s3 cp - "s3://my-backup/db-$(date +%F).sql.gz"
\`\`\`

## 되돌리기
\`\`\`bash
aws s3 cp s3://my-backup/db-2026-12-16.sql.gz - | gunzip | mysql 내DB
\`\`\`

> 백업은 되돌려 봐야 믿을 수 있어요. 가끔 다른 곳에 풀어서 확인해 주세요. 버전 관리가 없어서 지우거나 덮어쓴 파일은 되살릴 수 없으니, 꼭 필요한 파일은 다른 곳에도 한 벌 더 두세요.
` },

  { slug: "storage-api", cat: "storage", minutes: 6, title: "S3 API 지원 목록과 오류", desc: "쓸 수 있는 동작, 한도, 오류를 정리했어요.", body: `
## 저장소 동작
| 동작 | 지원 | 참고 |
|---|---|---|
| ListBuckets, HeadBucket, CreateBucket, DeleteBucket | 돼요 | 비어 있어야 지울 수 있어요 |
| GetBucketLocation | 돼요 | \`auto\` |
| Get · Put · DeleteBucketCors | 돼요 | 규칙 20개까지 |
| Get · Put · DeleteBucketLifecycle | 일부 | 저장소 전체를 날수로 지우는 규칙 하나 |
| GetBucketAcl, PutBucketAcl | 일부 | \`private\`, \`public-read\` |
| ListMultipartUploads | 돼요 | |
| 정책, 버전 관리, 태그, 암호화 설정, 복제, 알림, 웹사이트 | 안 돼요 | |

## 파일 동작
| 동작 | 지원 | 참고 |
|---|---|---|
| PutObject | 돼요 | \`If-None-Match: *\`, \`Content-MD5\`, 사용자 메타데이터 |
| GetObject, HeadObject | 돼요 | \`Range\`, \`If-Match\`, \`If-None-Match\`, \`If-Modified-Since\`, \`response-*\` |
| CopyObject | 돼요 | \`REPLACE\` 로 메타데이터 바꾸기 |
| DeleteObject, DeleteObjects | 돼요 | 한 번에 1,000개까지 |
| ListObjects, ListObjectsV2 | 돼요 | 접두어, 구분자, 한 번에 1,000개까지 |
| 나눠 올리기 전체, UploadPartCopy | 돼요 | |
| 미리 서명한 주소 | 돼요 | 최대 7일 |
| POST 양식 업로드, 파일별 ACL, 태그, Select, SSE-C | 안 돼요 | |

## 한도
| 항목 | 값 |
|---|---|
| 저장 용량, 파일 개수 | 제한 없음 |
| 저장소 | 20개 |
| 액세스 키 | 20개 |
| 파일 이름 | 1,024바이트 (한글은 한 글자에 3바이트) |
| 사용자 메타데이터 | 4KB |

## 자주 나는 오류
| 오류 | 뜻 | 할 일 |
|---|---|---|
| \`InvalidAccessKeyId\` 403 | 없는 키예요 | 액세스 키를 다시 복사해요 |
| \`SignatureDoesNotMatch\` 403 | 비밀 키나 서명이 달라요 | 비밀 키 앞뒤의 빈칸을 지우고, path style인지 확인해요 |
| \`RequestTimeTooSkewed\` 403 | 컴퓨터 시계가 틀려요 | 시각을 자동으로 맞춰요 |
| \`AccessDenied\` 403 | 키에 권한이 없어요 | 읽기만 되는 키인지, 저장소가 허용됐는지 봐요 |
| \`PaymentRequired\` 402 | 요금이 밀렸어요 | 포인트를 충전해요 |
| \`NoSuchBucket\` 404 | 없는 저장소예요 | 이름과 path style을 확인해요 |
| \`NoSuchKey\` 404 | 없는 파일이에요 | 이름은 대문자와 소문자를 구분해요 |
| \`BucketAlreadyExists\` 409 | 다른 사람이 쓰는 이름이에요 | 다른 이름을 써요 |
| \`BucketNotEmpty\` 409 | 파일이 남아 있어요 | 파일을 먼저 지워요 |
| \`PreconditionFailed\` 412 | 조건이 맞지 않아요 | 파일이 이미 있거나 바뀌었어요 |
| \`EntityTooSmall\` 400 | 조각이 너무 작아요 | 마지막이 아닌 조각은 5MB 이상으로 해요 |
| \`NotImplemented\` 501 | 지원하지 않는 기능이에요 | 위 표를 확인해요 |

오류에는 요청 번호(\`RequestId\`)가 들어 있어요. 문의할 때 같이 알려 주세요.

## curl로 부르기
curl 7.75 이상은 서명을 직접 만들어 줘요.

\`\`\`bash
curl --aws-sigv4 "aws:amz:auto:s3" --user "액세스_키:비밀_키" \\
  -T photo.png https://s3.audest.kr/my-files/photo.png
\`\`\`
` },
];
