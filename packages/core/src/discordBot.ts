// 디스코드 봇 호스팅 전용 기능: 토큰 연결 · 봇 정보 · 상태 · 시작 템플릿
// 토큰은 서버의 .env 파일(DISCORD_TOKEN)에 둔다. discord.js · discord.py 시작 템플릿이 이 파일을 읽는다.
import { db, t, eq, and, desc, gt, sql } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { logActivity } from "./activity";
import { scanBot, tokenVarOf, parseEnv } from "./botScan";

export const DISCORD_TOKEN_VAR = "DISCORD_TOKEN";
const ENV_FILE = "/.env";
const TOKEN_RE = /^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/;

async function discord<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`https://discord.com/api/v10${path}`, { headers: { Authorization: `Bot ${token}` }, signal: AbortSignal.timeout(8000) });
  if (res.status === 401) throw new Error("토큰이 맞지 않아요. 디스코드 개발자 포털에서 토큰을 다시 복사해 주세요.");
  if (!res.ok) throw new Error(`디스코드 응답 오류 (${res.status})`);
  return (await res.json()) as T;
}

/** .env 파일 읽기 · 쓰기 (다른 값은 그대로 둔다) */
async function readEnv(s: ServerRow): Promise<string> {
  return ops.files.read(s, ENV_FILE).catch(() => "");
}
function envGet(env: string, key: string) {
  return env.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1]?.trim().replace(/^["']|["']$/g, "") ?? null;
}
function envSet(env: string, key: string, value: string) {
  const line = `${key}=${value}`;
  return new RegExp(`^${key}=.*$`, "m").test(env) ? env.replace(new RegExp(`^${key}=.*$`, "m"), line) : `${env.replace(/\s*$/, "")}${env.trim() ? "\n" : ""}${line}\n`;
}

/** 1. 토큰 연결: 디스코드에 확인한 뒤 .env 에 저장 */
export async function setDiscordToken(s: ServerRow, token: string, actorId: string) {
  const tk = token.trim();
  if (!TOKEN_RE.test(tk)) throw new Error("봇 토큰 형식이 아니에요. 디스코드 개발자 포털 › Bot › Reset Token 에서 복사해 주세요.");
  const me = await discord<{ id: string; username: string }>(tk, "/users/@me");
  // 코드가 읽는 이름으로 넣는다 (TOKEN · BOT_TOKEN 을 쓰는 봇도 많다)
  const name = await scanBot(s).then((x) => x.tokenVar).catch(() => DISCORD_TOKEN_VAR);
  await ops.files.write(s, ENV_FILE, envSet(await readEnv(s), name, tk));
  await logActivity({ serverId: s.id, userId: actorId, action: "discord.token_set", meta: { bot: me.username } }); // 토큰은 기록하지 않는다
  return { username: me.username };
}

/** 저장하기 전에 어떤 봇의 토큰인지만 확인한다 */
export async function checkDiscordToken(token: string) {
  const tk = token.trim();
  if (!TOKEN_RE.test(tk)) throw new Error("봇 토큰 형식이 아니에요.");
  const me = await discord<{ id: string; username: string; avatar: string | null }>(tk, "/users/@me");
  return { username: me.username, avatar: me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128` : null };
}

export async function clearDiscordToken(s: ServerRow, actorId: string) {
  const env = await readEnv(s);
  await ops.files.write(s, ENV_FILE, env.replace(new RegExp(`^${tokenVarOf([...parseEnv(env).keys()])}=.*\\n?`, "m"), ""));
  await logActivity({ serverId: s.id, userId: actorId, action: "discord.token_cleared" });
}

/** 2 · 3. 봇 정보와 상태: 이름 · 사진 · 앱 ID(초대 링크용) · 들어가 있는 서버 수 · 켜짐 여부 · 마지막으로 멈춘 때 */
export async function discordBotInfo(s: ServerRow) {
  const [env, state, crashes] = await Promise.all([
    readEnv(s),
    ops.resources(s).then((r) => r.state).catch(() => "unknown"),
    db.select({ at: t.activityLogs.createdAt }).from(t.activityLogs)
      .where(and(eq(t.activityLogs.serverId, s.id), eq(t.activityLogs.action, "server.crashed"))).orderBy(desc(t.activityLogs.createdAt)).limit(1),
  ]);
  const [{ n: crashes7d } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.activityLogs)
    .where(and(eq(t.activityLogs.serverId, s.id), eq(t.activityLogs.action, "server.crashed"), gt(t.activityLogs.createdAt, new Date(Date.now() - 7 * 86_400_000))));
  const base = { state, running: state === "running", lastCrashAt: crashes[0]?.at ?? null, crashes7d, autoRestart: s.autoRestartCrash };
  const tokenVar = tokenVarOf([...parseEnv(env).keys()]), token = envGet(env, tokenVar);
  if (!token) return { connected: false as const, ...base };
  try {
    const [me, app, guilds] = await Promise.all([
      discord<{ id: string; username: string; avatar: string | null; discriminator: string }>(token, "/users/@me"),
      discord<{ id: string; name: string }>(token, "/oauth2/applications/@me").catch(() => null),
      discord<{ id: string }[]>(token, "/users/@me/guilds?limit=200").catch(() => []),
    ]);
    const avatar = me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128` : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(me.id) >> 22n) % 6}.png`;
    return { connected: true as const, ...base, tokenVar, bot: { id: me.id, username: me.username, avatar }, appId: app?.id ?? me.id, guilds: guilds.length, guildsMore: guilds.length >= 200 };
  } catch (e) {
    return { connected: false as const, ...base, error: e instanceof Error ? e.message : String(e) };
  }
}

/** 5. 시작 템플릿: 바로 돌아가는 봇 하나 (/안녕 명령어 + 상태 메시지) */
const STARTERS = {
  node: {
    "/package.json": JSON.stringify({ name: "my-discord-bot", version: "1.0.0", main: "index.js", scripts: { start: "node index.js" }, dependencies: { "discord.js": "^14.16.3", dotenv: "^16.4.5" } }, null, 2) + "\n",
    "/index.js": `// Audest 디스코드 봇 시작 템플릿 (discord.js)
// 토큰은 .env 파일의 DISCORD_TOKEN 에서 읽어요. 대시보드 › 봇 관리에서 연결하면 자동으로 들어가요.
require("dotenv").config();
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, ActivityType } = require("discord.js");

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

// 명령어 목록: 여기에 더 추가하면 돼요
const commands = [
  new SlashCommandBuilder().setName("안녕").setDescription("봇이 인사해요"),
  new SlashCommandBuilder().setName("핑").setDescription("봇 응답 속도를 알려줘요"),
].map((c) => c.toJSON());

client.once("ready", async () => {
  console.log(\`\${client.user.tag} 로 로그인했어요\`);
  client.user.setActivity("Audest에서 24시간", { type: ActivityType.Playing });
  await new REST().setToken(process.env.DISCORD_TOKEN).put(Routes.applicationCommands(client.user.id), { body: commands });
  console.log("명령어를 등록했어요");
});

client.on("interactionCreate", async (i) => {
  if (!i.isChatInputCommand()) return;
  if (i.commandName === "안녕") await i.reply(\`안녕하세요, \${i.user.displayName}님!\`);
  if (i.commandName === "핑") await i.reply(\`퐁! \${client.ws.ping}ms\`);
});

client.login(process.env.DISCORD_TOKEN);
`,
  },
  python: {
    "/requirements.txt": "discord.py>=2.4.0\npython-dotenv>=1.0.1\n",
    "/app.py": `# Audest 디스코드 봇 시작 템플릿 (discord.py)
# 토큰은 .env 파일의 DISCORD_TOKEN 에서 읽어요. 대시보드 › 봇 관리에서 연결하면 자동으로 들어가요.
import os
import discord
from discord import app_commands
from dotenv import load_dotenv

load_dotenv()
intents = discord.Intents.default()
client = discord.Client(intents=intents)
tree = app_commands.CommandTree(client)


@tree.command(name="안녕", description="봇이 인사해요")
async def hello(interaction: discord.Interaction):
    await interaction.response.send_message(f"안녕하세요, {interaction.user.display_name}님!")


@tree.command(name="핑", description="봇 응답 속도를 알려줘요")
async def ping(interaction: discord.Interaction):
    await interaction.response.send_message(f"퐁! {round(client.latency * 1000)}ms")


@client.event
async def on_ready():
    await client.change_presence(activity=discord.Game("Audest에서 24시간"))
    await tree.sync()
    print(f"{client.user} 로 로그인했어요. 명령어를 등록했어요")


client.run(os.environ["DISCORD_TOKEN"])
`,
  },
} as const;

export type StarterLang = keyof typeof STARTERS;

export async function installStarter(s: ServerRow, lang: StarterLang, actorId: string) {
  const files = STARTERS[lang];
  // 이미 있는 코드를 덮어쓰지 않게: 같은 이름 파일이 있으면 멈춘다
  const existing = new Set((await ops.files.list(s, "/").catch(() => [])).map((f) => `/${f.name}`));
  const clash = Object.keys(files).filter((f) => existing.has(f) && f !== "/requirements.txt" && f !== "/package.json");
  if (clash.length) throw new Error(`${clash.map((f) => f.slice(1)).join(", ")} 파일이 이미 있어요. 덮어쓰지 않으려고 멈췄어요.`);
  for (const [path, content] of Object.entries(files)) await ops.files.write(s, path, content);
  await logActivity({ serverId: s.id, userId: actorId, action: "discord.starter_installed", meta: { lang } });
  return { files: Object.keys(files).map((f) => f.slice(1)) };
}
