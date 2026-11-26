import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { verifyPassword, verifyTotp, decrypt } from "@aude/core/security";
import { route, body, rateLimit, HttpError, ok } from "@/lib/http";
import { createSession, clientIp } from "@/lib/session";
import { recordLogin } from "@/lib/auth";

const Schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totp: z.string().regex(/^\d{6}$/).optional(),
  fingerprint: z.string().max(128).optional(),
});

export const POST = route(async (req) => {
  const ip = await clientIp();
  await rateLimit(`login:${ip}`, 20, 900);
  const b = await body(req, Schema);
  await rateLimit(`login-email:${b.email.toLowerCase()}`, 10, 900);
  const user = await db.query.users.findFirst({ where: eq(t.users.email, b.email.toLowerCase().trim()) });
  if (!user?.passwordHash || !verifyPassword(b.password, user.passwordHash)) throw new HttpError(401, "이메일 또는 비밀번호가 올바르지 않습니다.");
  if (user.banned) throw new HttpError(403, `이용이 제한된 계정입니다. ${user.banReason ?? ""}`);
  if (user.totpEnabled && user.totpSecret) {
    if (!b.totp) return ok({ needsTotp: true });
    if (!verifyTotp(decrypt(user.totpSecret), b.totp)) throw new HttpError(401, "2단계 인증 코드가 올바르지 않습니다.");
  }
  await createSession(user.id);
  await recordLogin(user.id, b.fingerprint);
  return ok({ ok: true });
});
