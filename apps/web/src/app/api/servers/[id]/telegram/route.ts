import { z } from "zod";
import { botInfo, setBotToken, setBotMode } from "@aude/core/telegram";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "settings");
  if (a.server.category !== "TELEGRAM_BOT") throw bad("텔레그램 봇 서버가 아닙니다.");
  try { return await botInfo(a.server); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, z.object({ token: z.string().optional(), mode: z.enum(["POLLING", "WEBHOOK"]).optional(), path: z.string().regex(/^\/[\w\-/]*$/).optional() }));
  const out: Record<string, unknown> = {};
  if (b.token) out.bot = await setBotToken(a.server, b.token.trim(), a.user.id);
  if (b.mode) { await setBotMode(a.server, b.mode, a.user.id, b.path); out.mode = b.mode; }
  return out;
});
