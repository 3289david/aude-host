// Audest 디스코드("어데스트 호스팅")의 채널 · 역할을 봇 설정(discord_config)에 넣는다.
// 운영 서버에서 한 번:  npx tsx scripts/discord-config.mts
// 봇 환경변수: DISCORD_BOT_TOKEN, DISCORD_CLIENT_ID=1584117777596416085, DISCORD_GUILD_ID=1574446390245990511
import { db, t } from "@aude/db";

const CONFIG: Record<string, string> = {
  welcomeChannelId: "1584119906679652392",
  rulesChannelId: "1584119908436803705",
  announceChannelId: "1584119910219391036",
  nodePanelChannelId: "1584119980780294254",
  statsChannelId: "1584119982969725009",
  crashWatchChannelId: "1584119978049802280",
  modLogChannelId: "1584119972177911918",
  serverLogChannelId: "1584119963226996758",
  errorLogChannelId: "1584119965487861760",
  paymentLogChannelId: "1584119967287091374",
  adminLogChannelId: "1584119970189545572",
  ticketCategoryId: "1584119901327593624",
  tempVoiceLobbyId: "1584119937750925433",
  staffRoleId: "1584119873108185302",
  verifiedRoleId: "1584119874790096986",
};

for (const [key, value] of Object.entries(CONFIG)) {
  await db.insert(t.discordConfig).values({ key, value }).onConflictDoUpdate({ target: t.discordConfig.key, set: { value } });
  console.log(`${key} = ${value}`);
}
process.exit(0);
