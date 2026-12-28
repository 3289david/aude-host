import { diagnose } from "@aude/core/crashExplain";
import { assertAiQuota, recordAiUse } from "@aude/core/ai";
import { route, requireServer, rateLimit } from "@/lib/http";

export const maxDuration = 60;

/** 콘솔 오류 카드의 "AI 개요": 최근 로그를 읽고 무엇이 문제인지 쉬운 말로 */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "ai");
  await rateLimit(`ai-diag:${a.user.id}`, 10, 600);
  await assertAiQuota(a.user.id);
  const r = await diagnose(a.server);
  if (!r) return { summary: null, fix: null };
  await recordAiUse(a.user.id, id, r.units);
  return { summary: r.summary, fix: r.fix };
});
