import { startTelegramLink } from "@aude/core/telegramManage";
import { route, requireUser, bad, rateLimit } from "@/lib/http";

/** 텔레그램 연결 링크 (10분) */
export const POST = route(async () => {
  const u = await requireUser();
  await rateLimit(`tg-link:${u.id}`, 10, 3600);
  try { return await startTelegramLink(u.id); } catch (e) { throw bad(e instanceof Error ? e.message : "연결 링크를 만들지 못했어요."); }
});
