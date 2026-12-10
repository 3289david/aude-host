import { db, t, eq } from "@aude/db";
import { discord } from "@aude/core/discord";
import { grantReward } from "@aude/core/events";
import { route, requireUser, rateLimit, bad } from "@/lib/http";

// 디스코드 참여 이벤트: 디스코드 계정이 연결돼 있고 공식 디스코드에 들어와 있으면 쿠폰
export const POST = route(async () => {
  const u = await requireUser();
  await rateLimit(`evt-discord:${u.id}`, 10, 600);
  const me = await db.query.users.findFirst({ where: eq(t.users.id, u.id), columns: { discordId: true } });
  if (!me?.discordId) throw bad("먼저 계정 설정에서 디스코드를 연결해 주세요.");
  if (!process.env.DISCORD_GUILD_ID || !process.env.DISCORD_BOT_TOKEN) throw bad("지금은 확인할 수 없어요. 잠시 뒤에 다시 해 주세요.");
  const member = await discord.getMember(me.discordId);
  if (!member) throw bad("아직 공식 디스코드에 들어와 있지 않아요. 들어온 뒤에 다시 눌러 주세요.");
  const code = await grantReward(u.id, "discord");
  if (!code) throw bad("이미 받은 이벤트예요.");
  return { code };
});
