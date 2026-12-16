import { z } from "zod";
import { Action, domainAiTurn, runDomainAction } from "@aude/core/domainAi";
import { body, rateLimit, requireVerifiedUser, route } from "@/lib/http";
import { run } from "@/lib/run";

const In = z.discriminatedUnion("do", [
  z.object({ do: z.literal("ask"), message: z.string().min(1).max(2000), zoneId: z.string().max(60).optional(), history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) })).max(60) }),
  z.object({ do: z.literal("run"), action: Action }),
]);
/** 도메인 AI 도우미: 묻기 · 사용자가 확인한 일 실행 */
export const POST = route(async (req) => {
  const u = await requireVerifiedUser(), b = await body(req, In); await rateLimit(`domain-ai:${u.id}`, 60, 600);
  if (b.do === "ask") return run(() => domainAiTurn(u, b.history, b.message, b.zoneId)); await run(() => runDomainAction(u, b.action)); return { ok: true };
});
