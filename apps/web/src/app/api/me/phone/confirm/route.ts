import { z } from "zod";
import { finishPhoneVerification } from "@aude/core/phone";
import { route, requireUser, body, rateLimit, bad } from "@/lib/http";

/** 휴대폰 인증 확인: 문자가 도착했으면 계정에 번호 인증을 표시한다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`phone-confirm:${u.id}`, 30, 3600);
  const b = await body(req, z.object({ token: z.string().min(10).max(200) }));
  try { return await finishPhoneVerification(u.id, b.token); } catch (e) { throw bad(e instanceof Error ? e.message : "휴대폰 인증을 확인하지 못했어요."); }
});
