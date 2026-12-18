import type { Doc } from "./help";

// 처음 배우는 사람(학생)을 위한 가이드와 IPv6 가이드. 가이드 목록(help.ts)에 합쳐진다.
// 쉬운 말로, 한 번에 한 가지씩. 메뉴 이름은 화면에 나오는 그대로 쓴다.

export const LEARN_DOCS: Doc[] = [
  { slug: "learn-words", cat: "learn", minutes: 3, title: "서버가 뭐예요? 꼭 알아둘 말", desc: "서버, 주소, 포트, 콘솔이 무슨 뜻인지 알려 드려요.", body: `
서버는 **하루 종일 켜져 있는 컴퓨터**예요. 내 컴퓨터를 끄고 자도, 서버에 올린 봇과 게임은 계속 돌아가요.

## 알아둘 말
| 말 | 뜻 |
| --- | --- |
| 서버 | 계속 켜져 있는 컴퓨터예요. 봇이나 게임이 여기서 돌아가요. |
| 주소 | 서버를 찾아가는 이름이에요. 예: myclass.mine.pub |
| 포트 | 한 서버 안에 있는 여러 문의 번호예요. 예: 25565 |
| 콘솔 | 서버가 하는 말을 보고 명령을 넣는 창이에요. |
| 파일 | 서버에 들어 있는 코드와 설정이에요. |
| 토큰 | 봇의 비밀번호예요. 남에게 절대 보여 주면 안 돼요. |
| IPv6 | 인터넷 주소의 새 방식이에요. 주소가 아주 많아서 서버마다 하나씩 줄 수 있어요. |

## 서버 화면 둘러보기
- **콘솔**: 켜기 · 끄기 버튼과 서버가 하는 말이 보여요. 오류가 나면 여기에 빨간 글씨로 나와요.
- **파일**: 코드를 올리고 고쳐요.
- **백업**: 지금 상태를 저장해 둬요. 실수해도 되돌릴 수 있어요.
- **설정**: 주소, 포트, IPv6, 시작 방법을 바꿔요.

> 모르는 게 있으면 서버 화면의 AI 에게 "봇이 안 켜져요"처럼 말로 물어보세요.
` },
  { slug: "sftp-filezilla", cat: "learn", minutes: 5, title: "FileZilla로 파일 올리기 (SFTP)", desc: "큰 파일이나 폴더를 통째로 올리는 방법이에요.", body: `
파일이 많거나 크면 브라우저보다 **FileZilla** 프로그램이 편해요. FileZilla는 무료예요.

## 1. FileZilla 설치하기
filezilla-project.org 에서 **FileZilla Client** 를 받아 설치해요. 서버용(Server)이 아니라 **Client** 를 받아야 해요.

## 2. 접속 정보 확인하기
1. Audest에서 내 서버를 열어요.
2. **설정 → 고급 → 외부 프로그램 접속** 으로 가요.
3. **SFTP 접속** 옆 **보기** 를 눌러요.
4. 주소, 포트, 사용자를 확인하고 **비밀번호 받기** 를 눌러요.

> 비밀번호는 받을 때마다 바뀌어요. 받은 비밀번호는 메모장에 잠깐 적어 두세요.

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
- 왼쪽이 **내 컴퓨터**, 오른쪽이 **서버** 예요.
- 왼쪽에서 파일이나 폴더를 오른쪽으로 끌어다 놓으면 올라가요.
- 오른쪽에서 왼쪽으로 끌면 내 컴퓨터로 받아져요.

## 안 될 때
- **인증 실패**: 비밀번호를 다시 받아서 넣어요. 앞뒤에 빈칸이 들어가지 않았는지 봐요.
- **연결 시간 초과**: 포트 번호가 맞는지 봐요. 학교나 회사 와이파이는 막혀 있을 수 있어요.
` },
  { slug: "sftp-phone", cat: "learn", minutes: 3, title: "다른 프로그램으로 파일 옮기기 (WinSCP · 맥 · 폰)", desc: "FileZilla 말고 다른 프로그램을 쓰는 방법이에요.", body: `
접속 정보는 모두 **설정 → 고급 → 외부 프로그램 접속 → SFTP 접속** 에 있어요.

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

앱에서 SFTP 연결을 새로 만들고 같은 정보를 넣으면 돼요.

> 폰으로 고칠 때는 작은 설정 파일만 고치세요. 큰 파일은 컴퓨터가 안전해요.
` },
  { slug: "ssh-start", cat: "learn", minutes: 5, title: "SSH로 서버에 들어가기", desc: "터미널로 서버에 들어가 명령을 직접 넣어요.", body: `
SSH는 **글자로 서버를 조종하는 방법** 이에요. 버튼으로 안 되는 일도 명령어로 할 수 있어요.

## 1. 명령어 받기
1. 서버를 열고 **설정 → 고급 → 외부 프로그램 접속** 으로 가요.
2. **SSH** 옆 **보기** 를 누르고 **명령어 받기** 를 눌러요.
3. \`ssh 12345678@ssh.audest.kr\` 같은 명령어가 나와요. 숫자 8자리는 한 번만 쓸 수 있어요.

## 2. 터미널 열기
- **윈도우**: 시작 버튼에서 "터미널" 또는 "PowerShell" 을 찾아 열어요.
- **맥**: Spotlight(⌘ + 스페이스)에서 "터미널" 을 찾아 열어요.
- **폰**: Termius 앱을 써요.

## 3. 붙여 넣고 엔터
받은 명령어를 붙여 넣고 엔터를 눌러요. 처음에는 "계속할까요?(yes/no)" 가 나와요. \`yes\` 를 치고 엔터를 눌러요.

## 4. 나가기
\`exit\` 를 치거나 터미널 창을 닫으면 나와요.

> 숫자 코드는 5분이 지나거나 한 번 쓰면 사라져요. 다시 들어갈 때는 명령어를 새로 받아요.
` },
  { slug: "ssh-commands", cat: "learn", minutes: 6, title: "처음 쓰는 터미널 명령어", desc: "ls, cd, nano 처럼 자주 쓰는 명령어를 모았어요.", body: `
터미널에서 자주 쓰는 명령어예요. 하나씩 쳐 보면서 익혀요.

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
| \`curl -6 ifconfig.co\` | 내 서버의 IPv6 주소를 보여 줘요 |

> \`rm -rf\` 는 폴더를 통째로 지워요. 무엇을 지우는지 꼭 확인하고 쓰세요. 지우기 전에 **백업** 을 먼저 만들면 안전해요.
` },
  { slug: "first-discord-bot", cat: "learn", minutes: 8, title: "처음 만드는 디스코드 봇 (Node.js)", desc: "코드 한 파일로 대답하는 봇을 만들어 24시간 켜 둬요.", body: `
"안녕" 이라고 하면 "반가워요!" 라고 대답하는 봇을 만들어 봐요.

## 1. 디스코드에서 봇 만들기
1. discord.com/developers/applications 에서 **New Application** 을 눌러요.
2. 왼쪽 **Bot** 메뉴에서 **Reset Token** 을 눌러 토큰을 복사해요.
3. 같은 화면 아래 **Message Content Intent** 를 켜요.
4. **OAuth2 → URL Generator** 에서 \`bot\` 을 고르고, 나온 주소로 내 디스코드 서버에 봇을 초대해요.

> 토큰은 봇의 비밀번호예요. 친구에게도, 유튜브 화면에도 보여 주면 안 돼요.

## 2. 서버 만들기
Audest **주문** 에서 **디스코드 봇** 을 고르고, 언어는 **Node.js** 로 골라요. 무료 서버도 괜찮아요.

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
**콘솔** 에서 **켜기** 를 눌러요. "켜졌어요!" 가 나오면 성공이에요. 내 디스코드 서버에 "안녕" 이라고 쳐 보세요.

## 안 될 때
- **Used disallowed intents**: 1단계 3번 Message Content Intent 를 켜요.
- **TokenInvalid**: 토큰을 다시 받아서 넣어요.
- **Cannot find module 'discord.js'**: package.json 이 있는지 보고 다시 켜요.
` },
  { slug: "first-python-bot", cat: "learn", minutes: 6, title: "파이썬으로 디스코드 봇 만들기", desc: "discord.py 로 같은 봇을 파이썬으로 만들어요.", body: `
디스코드 개발자 화면에서 봇을 만드는 방법은 **처음 만드는 디스코드 봇** 1단계와 같아요.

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

> 시작 파일 이름이 main.py 가 아니면 **설정 → 시작 설정** 에서 바꿔요.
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
**설정 → 환경변수** 에 이름은 \`TELEGRAM_TOKEN\`, 값은 받은 토큰으로 넣어요. 그다음 **콘솔** 에서 켜요.
` },
  { slug: "my-address", cat: "learn", minutes: 2, title: "내 서버 주소 쓰기 (이름.mine.pub)", desc: "서버를 만들면 생기는 주소를 친구에게 알려 줘요.", body: `
서버를 만들면 **이름.mine.pub** 주소가 자동으로 생겨요. 서버 이름이 "My Server" 면 \`my-server.mine.pub\` 처럼 만들어져요. 이름이 겹치거나 한글이면 뒤에 글자가 붙어요.

## 어디서 보나요?
**콘솔** 위쪽과 **설정 → 주소 · 포트** 에 있어요. 옆 복사 버튼을 눌러 친구에게 보내요.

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

export const IPV6_DOCS: Doc[] = [
  { slug: "ipv6-what", cat: "ipv6", minutes: 3, title: "IPv6가 뭐예요?", desc: "서버마다 주소를 하나씩 주는 이유를 알려 드려요.", body: `
인터넷의 모든 컴퓨터에는 **IP 주소** 가 있어요. 예전 방식(IPv4)은 주소가 모자라서, 여러 서버가 주소 하나를 같이 쓰는 일이 많아요.

**IPv6** 는 새 방식이에요. 주소가 아주아주 많아서 서버마다 하나씩 줄 수 있어요.

| | IPv4 | IPv6 |
| --- | --- | --- |
| 생김새 | 203.0.113.7 | 2001:db8:a1::7f3a |
| 주소 수 | 약 43억 개 | 셀 수 없이 많아요 |
| Audest 에서 | 여러 서버가 같이 써요 | 서버마다 하나씩 |

## 내 주소는 어디서 보나요?
서버를 열고 **설정 → IPv6** 로 가요. **기본 · 나가는 주소** 가 내 서버 주소예요. 메뉴 왼쪽 **IPv6** 에서 내 모든 주소를 한 번에 볼 수 있어요.

## 돈을 내야 하나요?
아니요. 서버마다 1개가 자동으로 생기고, 15개까지 더 받아도 무료예요.
` },
  { slug: "ipv6-bots", cat: "ipv6", minutes: 4, title: "봇이 남 때문에 막히지 않게", desc: "IPv6 로 디스코드 · 텔레그램 요청을 보내는 방법이에요.", body: `
디스코드나 텔레그램은 한 주소에서 요청이 너무 많이 오면 **429 (Too Many Requests)** 를 보내고 잠깐 막아요. 주소를 같이 쓰는 봇이 많으면, 한 봇이 많이 보낼 때 모두 함께 막힐 수 있어요.

Audest 는 봇마다 IPv6 주소가 따로 있어서 **남의 봇 때문에 막히지 않아요.**

## 따로 할 일이 있나요?
없어요. 서버 안에 IPv6 가 들어 있어서 디스코드와 텔레그램 요청은 알아서 IPv6 로 나가요. 확인하고 싶으면 **콘솔** 에서 이렇게 쳐 보세요.

\`\`\`bash
curl -6 ifconfig.co
\`\`\`

**설정 → IPv6** 의 기본 주소와 같은 주소가 나오면 돼요.

## 그래도 429가 나요
디스코드와 텔레그램은 **봇마다** 정한 속도 제한도 있어요. 이건 주소를 바꿔도 똑같아요. 이렇게 고쳐요.
- 메시지를 한꺼번에 많이 보내지 말고 조금씩 나눠 보내요.
- 429 를 받으면 알려 준 시간(retry_after)만큼 기다렸다가 다시 보내요. discord.js 와 discord.py 는 알아서 기다려 줘요.
- 같은 메시지를 계속 고치는 코드(예: 1초마다 상태 바꾸기)를 줄여요.

> 막힌 것을 피하려고 주소를 계속 바꿔 가며 보내면 디스코드 규칙 위반이에요. 그렇게 쓰면 봇과 서버가 멈출 수 있어요.
` },
  { slug: "ipv6-anywhere", cat: "ipv6", minutes: 6, title: "집 컴퓨터에 IPv6 연결하기", desc: "WireGuard 앱으로 집 컴퓨터나 라즈베리파이에 IPv6 대역을 이어요.", body: `
**어디서나 연결** 을 쓰면 집 컴퓨터, 노트북, 라즈베리파이에 IPv6 대역(/64)이 생겨요. 우리 집 인터넷이 IPv6 를 주지 않아도 돼요.

## 1. 연결 만들기
1. 왼쪽 메뉴 **IPv6** 를 열어요.
2. **연결 만들기** 를 누르고 이름(예: 내 컴퓨터)을 적어요.
3. **설정 파일 받기** 를 눌러 \`.conf\` 파일을 받아요.

> 설정 파일에는 비밀 키가 들어 있어요. 남에게 보내지 마세요.

## 2. WireGuard 설치하기
- **윈도우 · 맥**: wireguard.com/install 에서 받아요.
- **폰**: 앱 스토어에서 WireGuard 를 받아요.
- **라즈베리파이 (리눅스)**: \`sudo apt install wireguard\`

## 3. 설정 파일 넣기
- **윈도우 · 맥 · 폰**: 앱에서 **파일에서 터널 가져오기** 로 받은 파일을 고르고 **활성화** 를 눌러요.
- **리눅스**:

\`\`\`bash
sudo cp audest-*.conf /etc/wireguard/audest.conf
sudo wg-quick up audest
sudo systemctl enable wg-quick@audest
\`\`\`

## 4. 확인하기
\`\`\`bash
curl -6 ifconfig.co
\`\`\`

받은 대역 안의 주소가 나오면 성공이에요. **IPv6** 화면에서 **연결됨** 으로 바뀌어요.

## 밖에서 들어오게 하기
처음에는 아무도 못 들어오게 막혀 있어요. 집에서 웹 서버를 열었다면 **들어오는 연결 → 설정** 에서 TCP 80, 443 처럼 열 포트만 허용해요.
` },
  { slug: "ipv6-firewall", cat: "ipv6", minutes: 4, title: "IPv6 방화벽과 역방향 DNS", desc: "주소마다 열 포트를 정하고, 주소에 이름을 붙여요.", body: `
## 방화벽
**설정 → IPv6** 에서 주소마다 **방화벽 → 설정** 을 눌러요.

- **서버 포트는 열어 두기** 를 켜면, 서버에 잡혀 있는 포트(예: 마인크래프트 25565)는 자동으로 열려요.
- 규칙은 위에서부터 차례로 봐요. 맞는 규칙이 없으면 막아요.
- **보내는 곳** 에 주소나 대역을 넣으면 그곳에서 오는 연결만 골라요. 비우면 모두예요.
- 나가는 연결과 핑은 늘 돼요.

| 하고 싶은 일 | 규칙 |
| --- | --- |
| 웹사이트 열기 | 허용 · TCP · 80,443 |
| 내 집에서만 SSH | 허용 · TCP · 22 · 보내는 곳에 우리 집 대역 |
| 어떤 대역 막기 | 차단 · 모두 · 비움 · 보내는 곳에 그 대역 (맨 위에) |

## 역방향 DNS
주소를 이름으로 보이게 해요. 메일을 직접 보내는 서버에 필요해요.
1. 먼저 내 이름(예: \`mail.example.com\`)의 **AAAA 레코드** 가 이 IPv6 주소를 가리키게 해요.
2. **역방향 DNS → 설정** 에 그 이름을 넣고 저장해요.

남의 이름을 쓰지 못하게, AAAA 가 맞는지 확인한 뒤에 저장돼요.
` },
  { slug: "ipv6-api", cat: "ipv6", minutes: 4, title: "API로 IPv6 받기", desc: "내 프로그램에서 주소를 받고 돌려주고 방화벽을 바꿔요.", body: `
## 토큰 만들기
**계정 → 개발자 → API 토큰** 에서 **IPv6 보기**, **IPv6 받기 · 바꾸기** 권한으로 토큰을 만들어요.

## 내 주소 보기
\`\`\`bash
curl https://api.audest.kr/v1/ipv6 -H "Authorization: Bearer $AUDE_TOKEN"
\`\`\`

## 주소 하나 더 받기
\`\`\`bash
curl -X POST https://api.audest.kr/v1/ipv6 \\
  -H "Authorization: Bearer $AUDE_TOKEN" -H "Content-Type: application/json" \\
  -d '{"action":"allocate","serverId":"서버 ID","label":"두 번째 봇"}'
\`\`\`

## 할 수 있는 일
| action | 넣을 값 | 하는 일 |
| --- | --- | --- |
| allocate | serverId, label | 주소를 하나 더 받아요 |
| release | id | 받은 주소를 돌려줘요 |
| ptr | id, host | 역방향 DNS 를 넣어요 (빈 값이면 지워요) |
| label | id, label | 이름을 바꿔요 |
| firewall | id, rules, openServerPorts | 방화벽을 바꿔요 |

방화벽 규칙은 \`{"action":"allow","proto":"tcp","ports":"80,443","from":"any"}\` 처럼 적어요. 기본 주소는 release 로 돌려줄 수 없어요.

## 새 주소를 봇에서 쓰려면
받은 주소는 서버로 **들어오는** 연결에 쓰여요. 밖으로 나가는 요청은 기본 주소로 나가요.
` },
  { slug: "ipv6-backup", cat: "ipv6", minutes: 2, title: "IPv6 설정 백업과 되돌리기", desc: "방화벽과 이름을 실수로 바꿨을 때 되돌려요.", body: `
주소 이름, 방화벽, 역방향 DNS, 집 연결 설정을 **하루에 한 번** 자동으로 저장해요. 최근 14개가 남아요.

## 되돌리기
1. 왼쪽 메뉴 **IPv6** 에서 **설정 백업 → 열기** 를 눌러요.
2. 돌아가고 싶은 날짜 옆 **되돌리기** 를 눌러요.

## 바꾸기 전에 저장하기
크게 바꾸기 전에는 **지금 저장** 을 눌러 두면 안전해요. **파일로 받기** 로 내 컴퓨터에도 보관할 수 있어요.

> 되돌리기는 지금 가진 주소와 연결의 설정만 바꿔요. 이미 돌려준 주소를 다시 받아 오지는 않아요.
` },
];
