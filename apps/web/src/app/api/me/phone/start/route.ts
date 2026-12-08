import { z } from "zod";
import { startPhoneVerification } from "@aude/core/phone";
import { route, requireUser, body, rateLimit, bad } from "@/lib/http";

/** 휴대폰 인증 시작: 보낼 문자 내용과 받는 번호를 돌려준다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`phone-start:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ phone: z.string().max(20) }));
  try { return await startPhoneVerification(b.phone); } catch (e) { throw bad(e instanceof Error ? e.message : "휴대폰 인증을 시작하지 못했어요."); }
});
