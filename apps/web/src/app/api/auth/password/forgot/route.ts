import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { route, body, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";
import { sendResetEmail } from "@/lib/auth";
import { requireCaptcha } from "@/lib/captcha";

export const POST = route(async (req) => {
  await rateLimit(`forgot:${await clientIp()}`, 5, 3600);
  const b = await body(req, z.object({ email: z.string().email(), altcha: z.string().max(8000).optional() }));
  await requireCaptcha(b.altcha);
  const u = await db.query.users.findFirst({ where: eq(t.users.email, b.email.toLowerCase().trim()) });
  if (u) await sendResetEmail(u);
  return { ok: true }; // 가입 여부 노출 방지
});
