import { z } from "zod";
import { advise } from "@aude/core/advisor";
import { route, body, rateLimit, bad } from "@/lib/http";
import { clientIp, getUser } from "@/lib/session";
import { requireCaptcha } from "@/lib/captcha";

/** AI 서버 상담 (누구나). 로그인 안 했으면 사람 확인을 하고, 횟수를 적게 */
export const POST = route(async (req) => {
  const b = await body(req, z.object({
    question: z.string().min(2).max(600),
    history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(1500) })).max(8).default([]),
    altcha: z.string().max(8000).optional(),
  }));
  const u = await getUser();
  if (u) await rateLimit(`advisor-u:${u.id}`, 30, 3600);
  else {
    await rateLimit(`advisor:${await clientIp()}`, 10, 3600);
    await requireCaptcha(b.altcha);
  }
  try { return await advise(b.question.trim(), b.history); } catch (e) { throw bad(e instanceof Error ? e.message : "답을 만들지 못했어요."); }
});
