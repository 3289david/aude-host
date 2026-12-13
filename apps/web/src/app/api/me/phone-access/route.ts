import { z } from "zod";
import { phoneStatus, setupPhone, disablePhone } from "@aude/core/phoneIvr";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

/** 070 전화 관리 상태 · 통화 기록 */
export const GET = route(async () => {
  const u = await requireUser();
  return phoneStatus(u.id);
});

/** 켜기 (번호 · 비밀번호 6자리) */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`phone-setup:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ phone: z.string().max(20), pin: z.string().max(6) }));
  try { await setupPhone(u, b.phone, b.pin); } catch (e) { throw bad(e instanceof Error ? e.message : "켜지 못했어요."); }
  return { ok: true };
});

export const DELETE = route(async () => {
  const u = await requireUser();
  await disablePhone(u.id);
  return { ok: true };
});
