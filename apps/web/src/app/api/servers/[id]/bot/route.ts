import { z } from "zod";
import { scanBot, autoSetupBot, unpackBot, switchLang } from "@aude/core/botScan";
import { can } from "@aude/core/permissions";
import { route, requireServer, body, bad, rateLimit } from "@/lib/http";

export const maxDuration = 60;
const only = (category: string) => { if (category !== "DISCORD_BOT" && category !== "TELEGRAM_BOT" && category !== "APP") throw bad("봇 서버가 아니에요."); };

/** 코드에서 알아낸 언어 · 시작 파일 · 패키지 · 환경변수 (값은 보내지 않는다) */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "files.read");
  only(a.server.category);
  await rateLimit(`bot-scan:${a.user.id}`, 60, 300);
  return scanBot(a.server);
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.write");
  only(a.server.category);
  await rateLimit(`bot-setup:${a.user.id}`, 20, 600);
  const b = await body(req, z.discriminatedUnion("action", [z.object({ action: z.literal("auto") }), z.object({ action: z.literal("unzip"), file: z.string().max(200) }), z.object({ action: z.literal("switch"), lang: z.enum(["node", "python", "java", "rust"]) })]));
  const startup = a.isStaff || can(a.role, "startup");
  if (b.action === "auto") return autoSetupBot(a.server, a.user.id, startup);
  if (b.action === "unzip") { await unpackBot(a.server, b.file); return { ok: true }; }
  if (!startup) throw bad("언어를 바꿀 권한이 없어요.");
  await switchLang(a.server, b.lang, a.user.id);
  return { ok: true };
});
