import { z } from "zod";
import { discordBotInfo, setDiscordToken, checkDiscordToken, clearDiscordToken, installStarter } from "@aude/core/discordBot";
import { route, requireServer, body, bad, rateLimit } from "@/lib/http";

/** 디스코드 봇 서버 전용: 봇 정보 · 상태 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "settings");
  if (a.server.category !== "DISCORD_BOT") throw bad("디스코드 봇 서버가 아니에요.");
  await rateLimit(`bot-info:${a.user.id}`, 60, 60);
  return discordBotInfo(a.server);
});

/** 토큰 연결 · 해제, 시작 템플릿 설치 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  if (a.server.category !== "DISCORD_BOT") throw bad("디스코드 봇 서버가 아니에요.");
  const b = await body(req, z.object({ token: z.string().max(200).optional(), clear: z.boolean().optional(), check: z.string().max(200).optional(), starter: z.enum(["node", "python"]).optional() }));
  try {
    if (b.clear) { await clearDiscordToken(a.server, a.user.id); return { ok: true }; }
    if (b.check) { await rateLimit(`bot-token:${a.user.id}`, 30, 600); return await checkDiscordToken(b.check); }
    if (b.token) await rateLimit(`bot-token:${a.user.id}`, 30, 600);
    if (b.token) return await setDiscordToken(a.server, b.token, a.user.id);
    if (b.starter) return await installStarter(a.server, b.starter, a.user.id);
  } catch (e) { throw bad(e instanceof Error ? e.message : "처리하지 못했어요."); }
  throw bad("할 일을 골라 주세요.");
});
