import { z } from "zod";
import { finishPhoneVerification, cancelPhoneVerification } from "@aude/core/phone";
import { route, requireUser, body, rateLimit, bad } from "@/lib/http";

/** 휴대폰 인증 확인: 받은 숫자를 맞춰 보거나, 내가 보낸 문자 · 전화가 도착했는지 본다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`phone-confirm:${u.id}`, 120, 3600);
  const b = await body(req, z.object({ token: z.string().min(10).max(2000), code: z.string().max(12).optional() }));
  try { return await finishPhoneVerification(u.id, b.token, b.code); } catch (e) { throw bad(e instanceof Error ? e.message : "휴대폰 인증을 확인하지 못했어요."); }
});

/** 그만두기 */
export const DELETE = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ token: z.string().min(10).max(2000) }));
  await cancelPhoneVerification(u.id, b.token).catch(() => undefined);
  return { ok: true };
});
