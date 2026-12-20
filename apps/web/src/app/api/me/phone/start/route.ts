import { z } from "zod";
import { startPhoneVerification, phoneMethods } from "@aude/core/phone";
import { route, requireUser, body, rateLimit, bad } from "@/lib/http";

/** 쓸 수 있는 인증 방법 */
export const GET = route(async () => { await requireUser(); return { methods: phoneMethods() }; });

/** 휴대폰 인증 시작: 문자 · 전화로 코드 받기, 또는 내가 문자 · 전화 보내기 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`phone-start:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ phone: z.string().max(20), method: z.enum(["sms", "call", "sms_inbound", "call_inbound"]).default("sms") }));
  try { return await startPhoneVerification(u.id, b.phone, b.method); } catch (e) { throw bad(e instanceof Error ? e.message : "휴대폰 인증을 시작하지 못했어요."); }
});
