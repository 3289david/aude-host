import type { Doc } from "./help";

// 기초 가이드. 가이드 목록(help.ts)에 합쳐진다.
// 읽는 사람은 청소년이에요. 서버 · 포트 · 베드락 같은 말은 풀어 쓰지 않고, 한 번에 한 가지씩. 메뉴 이름은 화면에 나오는 그대로 쓴다.

export const LEARN_DOCS: Doc[] = [
  { slug: "sftp-filezilla", cat: "learn", minutes: 5, title: "FileZilla로 파일 올리기 (SFTP)", desc: "큰 파일이나 폴더를 통째로 올리는 방법이에요.", body: `
파일이 많거나 크면 **FileZilla** 가 편해요.

## 1. FileZilla 설치하기
filezilla-project.org 에서 **FileZilla Client** 를 받아요.

## 2. 접속 정보 확인하기
1. Audest에서 내 서버를 열어요.
2. 위쪽 메뉴에서 **SFTP** 를 눌러요. 봇은 **파일 → SFTP** 에 있어요.
3. 주소, 포트, 아이디를 확인하고 **비밀번호 받기** 를 눌러요.

> 비밀번호는 받을 때마다 바뀌어요.

## 3. 접속하기
FileZilla 위쪽 칸에 이렇게 넣어요.

| 칸 | 넣을 것 |
| --- | --- |
| 호스트 | sftp:// 다음에 주소 (예: sftp://node1.audest.kr) |
| 사용자명 | 화면의 사용자 |
| 비밀번호 | 받은 비밀번호 |
| 포트 | 화면의 포트 (예: 2022) |

**빠른 연결** 을 누르면 돼요. "알 수 없는 호스트 키" 창이 나오면 **확인** 을 눌러요.

## 4. 파일 올리기
왼쪽(내 컴퓨터)에서 오른쪽(서버)으로 끌어다 놓으면 올라가요.

## 안 될 때
- **인증 실패**: 비밀번호를 다시 받아서 넣어요. 앞뒤에 빈칸이 들어가지 않았는지 봐요.
- **연결 시간 초과**: 포트 번호가 맞는지 봐요. 학교나 회사 와이파이는 막혀 있을 수 있어요.
` },
  { slug: "sftp-phone", cat: "learn", minutes: 3, title: "다른 프로그램으로 파일 옮기기 (WinSCP · 맥 · 폰)", desc: "FileZilla 말고 다른 프로그램을 쓰는 방법이에요.", body: `
접속 정보는 모두 **SFTP** 메뉴에 있어요. 봇은 **파일 → SFTP** 에 있어요.

## WinSCP (윈도우)
1. winscp.net 에서 받아 설치해요.
2. **새 사이트** 에서 파일 프로토콜을 **SFTP** 로 골라요.
3. 호스트 이름, 포트 번호, 사용자 이름, 비밀번호를 넣고 **로그인** 을 눌러요.

## 맥
Cyberduck(무료)을 쓰거나, 터미널에서 이렇게 들어가요.

\`\`\`bash
sftp -P 포트 사용자@주소
\`\`\`

들어간 뒤에는 \`put 파일이름\` 으로 올리고, \`get 파일이름\` 으로 받아요.

## 폰
- 안드로이드: **Termius** 나 **Material Files** 앱
- 아이폰: **Termius** 앱

SFTP 연결을 만들고 같은 정보를 넣어요.
` },
  { slug: "ssh-start", cat: "learn", minutes: 5, title: "SSH로 서버에 들어가기", desc: "터미널로 서버에 들어가 명령을 직접 넣어요.", body: `
## 1. 명령어 받기
1. 서버를 열고 **SFTP** 메뉴로 가요. 봇은 **파일 → SFTP**, 데이터베이스는 **백업 → SFTP** 에 있어요.
2. 아래쪽 **터미널로 콘솔 접속** 에서 **명령어 받기** 를 눌러요.
3. \`ssh abcd2345wxyz@ssh.audest.kr\` 같은 명령어가 나와요. @ 앞의 코드는 한 번만 쓸 수 있어요.

## 2. 터미널 열기
- **윈도우**: 시작 버튼에서 "터미널" 또는 "PowerShell" 을 찾아 열어요.
- **맥**: Spotlight(⌘ + 스페이스)에서 "터미널" 을 찾아 열어요.
- **폰**: Termius 앱을 써요.

## 3. 붙여 넣고 엔터
받은 명령어를 붙여 넣고 엔터. 처음 접속할 때 나오는 질문에는 \`yes\`.

## 4. 나가기
\`exit\`

> 숫자 코드는 5분이 지나거나 한 번 쓰면 사라져요. 다시 들어갈 때는 명령어를 새로 받아요.
` },
  { slug: "ssh-commands", cat: "learn", minutes: 6, title: "자주 쓰는 터미널 명령어", desc: "ls, cd, nano 처럼 자주 쓰는 명령어를 모았어요.", body: `
## 둘러보기
| 명령어 | 하는 일 |
| --- | --- |
| \`ls\` | 지금 폴더에 있는 파일을 보여 줘요 |
| \`cd 폴더\` | 그 폴더로 들어가요 |
| \`cd ..\` | 한 칸 위 폴더로 나가요 |
| \`pwd\` | 지금 어느 폴더에 있는지 알려 줘요 |
| \`cat 파일\` | 파일 내용을 보여 줘요 |

## 만들고 고치기
| 명령어 | 하는 일 |
| --- | --- |
| \`mkdir 폴더\` | 새 폴더를 만들어요 |
| \`nano 파일\` | 파일을 고쳐요. 저장은 Ctrl+O, 나가기는 Ctrl+X |
| \`cp 원본 사본\` | 파일을 복사해요 |
| \`mv 원래 새이름\` | 이름을 바꾸거나 옮겨요 |
| \`rm 파일\` | 파일을 지워요. **되돌릴 수 없어요** |

## 서버 상태 보기
| 명령어 | 하는 일 |
| --- | --- |
| \`top\` | CPU와 메모리를 많이 쓰는 프로그램을 보여 줘요 (나가기 q) |
| \`df -h\` | 저장공간이 얼마나 남았는지 보여 줘요 |

> \`rm -rf\` 는 되돌릴 수 없어요. 먼저 **백업** 하세요.
` },
  { slug: "first-discord-bot", cat: "learn", minutes: 8, title: "디스코드 봇 만들기 (Node.js)", desc: "코드 한 파일로 대답하는 봇을 만들어 24시간 켜 둬요.", body: `
## 1. 디스코드에서 봇 만들기
1. discord.com/developers/applications 에서 **New Application** 을 눌러요.
2. 왼쪽 **Bot** 메뉴에서 **Reset Token** 을 눌러 토큰을 복사해요.
3. 같은 화면 아래 **Message Content Intent** 를 켜요.
4. **OAuth2 → URL Generator** 에서 \`bot\` 을 고르고, 나온 주소로 내 디스코드 서버에 봇을 초대해요.

> 토큰은 남에게 보여 주지 마세요.

## 2. 서버 만들기
Audest **주문** 에서 **디스코드 봇** 을 고르고, 언어는 **Node.js** 로 골라요.

## 3. 토큰 넣기
서버를 열고 **봇 관리 → 봇 연결** 에 복사한 토큰을 붙여 넣어요. 코드에서는 \`process.env.DISCORD_TOKEN\` 으로 꺼내 써요.

## 4. 코드 올리기
**파일** 탭에서 \`index.js\` 파일을 만들고 이렇게 적어요.

\`\`\`js
const { Client, GatewayIntentBits } = require("discord.js");

const bot = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

bot.on("ready", () => console.log(bot.user.tag + " 켜졌어요!"));

bot.on("messageCreate", (msg) => {
  if (msg.author.bot) return;
  if (msg.content === "안녕") msg.reply("반가워요!");
});

bot.login(process.env.DISCORD_TOKEN);
\`\`\`

그리고 \`package.json\` 파일도 만들어요.

\`\`\`json
{ "dependencies": { "discord.js": "^14.16.0" } }
\`\`\`

## 5. 켜기
**콘솔** 에서 **켜기** 를 눌러요. "켜졌어요!" 가 나오면 성공이에요.

## 안 될 때
- **Used disallowed intents**: 1단계 3번 Message Content Intent 를 켜요.
- **TokenInvalid**: 토큰을 다시 받아서 넣어요.
- **Cannot find module 'discord.js'**: package.json 이 있는지 보고 다시 켜요.
` },
  { slug: "first-python-bot", cat: "learn", minutes: 6, title: "파이썬으로 디스코드 봇 만들기", desc: "discord.py 로 같은 봇을 파이썬으로 만들어요.", body: `
디스코드 개발자 화면에서 봇을 만드는 방법은 **디스코드 봇 만들기 (Node.js)** 1단계와 같아요.

## 1. 서버 만들기
**주문** 에서 **디스코드 봇** 을 고르고 언어를 **Python** 으로 골라요.

## 2. 파일 두 개 만들기
\`requirements.txt\`

\`\`\`text
discord.py>=2.4
\`\`\`

\`main.py\`

\`\`\`python
import os
import discord

intents = discord.Intents.default()
intents.message_content = True
bot = discord.Client(intents=intents)

@bot.event
async def on_ready():
    print(f"{bot.user} 켜졌어요!")

@bot.event
async def on_message(msg):
    if msg.author.bot:
        return
    if msg.content == "안녕":
        await msg.reply("반가워요!")

bot.run(os.environ["DISCORD_TOKEN"])
\`\`\`

## 3. 토큰 넣고 켜기
**봇 관리 → 봇 연결** 에 토큰을 넣고 **콘솔** 에서 켜요.

> 시작 파일 이름이 main.py 가 아니면 **봇 관리 → 시작 설정** 에서 바꿔요.
` },
  { slug: "first-telegram-bot", cat: "learn", minutes: 5, title: "텔레그램 봇 만들기", desc: "BotFather 에서 토큰을 받고 봇을 켜요.", body: `
## 1. 토큰 받기
1. 텔레그램에서 **@BotFather** 를 찾아 대화를 시작해요.
2. \`/newbot\` 을 보내고, 봇 이름과 아이디(끝이 bot)를 정해요.
3. 받은 토큰을 복사해요.

## 2. 서버 만들기
**주문** 에서 **텔레그램 봇** 을 고르고 언어를 골라요.

## 3. 코드 올리기 (Node.js 예시)
\`package.json\`

\`\`\`json
{ "dependencies": { "telegraf": "^4.16.3" } }
\`\`\`

\`index.js\`

\`\`\`js
const { Telegraf } = require("telegraf");
const bot = new Telegraf(process.env.TELEGRAM_TOKEN);

bot.start((ctx) => ctx.reply("안녕하세요! 저는 새 봇이에요."));
bot.hears("안녕", (ctx) => ctx.reply("반가워요!"));

bot.launch();
console.log("텔레그램 봇이 켜졌어요!");
\`\`\`

## 4. 토큰 넣고 켜기
**텔레그램 → 환경변수** 에 이름은 \`TELEGRAM_TOKEN\`, 값은 받은 토큰으로 넣어요. 그다음 **콘솔** 에서 켜요.
` },
  { slug: "my-address", cat: "learn", minutes: 2, title: "내 서버 주소 쓰기", desc: "서버를 만들면 생기는 주소를 친구에게 알려 줘요.", body: `
서버를 만들면 주소가 자동으로 생겨요. 마인크래프트 서버는 **이름.mine.pub**, 나머지는 **이름.krl.kr** 이에요. 이름이 겹치면 뒤에 글자가 붙어요.

## 어디서 보나요?
서버 화면 맨 위와 **설정 → 주소** 에 있어요.

## 마인크래프트
자바 에디션은 포트 없이 **주소만** 넣으면 들어와요. 베드락은 주소와 포트를 함께 넣어요.

## 이름 바꾸기
**서버 주소** 메뉴에서 새 이름을 만들고, 예전 주소는 지우면 돼요. 무료로 10개까지 더 만들 수 있어요.
` },
  { slug: "safe-secrets", cat: "learn", minutes: 3, title: "토큰과 비밀번호 지키기", desc: "봇을 빼앗기지 않는 방법이에요.", body: `
토큰이나 비밀번호가 새어 나가면 다른 사람이 내 봇과 서버를 마음대로 쓸 수 있어요.

## 꼭 지킬 것
- 토큰은 **코드에 직접 쓰지 말고** 환경변수나 **봇 연결** 에 넣어요.
- GitHub 에 올릴 때 토큰이 든 파일(\`.env\`)은 올리지 않아요.
- 화면을 녹화하거나 스크린샷을 올릴 때 토큰이 보이지 않는지 봐요.
- "무료 니트로를 줄게, 토큰을 알려 줘" 같은 말은 모두 사기예요.

## 새어 나갔으면
1. 디스코드 개발자 화면에서 **Reset Token** 을 눌러 새 토큰을 받아요.
2. 새 토큰을 **봇 연결** 에 다시 넣어요.
3. **계정 → 보안** 에서 비밀번호를 바꾸고 2단계 인증을 켜요.
` },
];
