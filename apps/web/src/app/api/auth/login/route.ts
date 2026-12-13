import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { verifyPassword, verifyTotp, decrypt, hashPassword } from "@aude/core/security";

// 없는 이메일도 같은 시간이 걸리게 (가입 여부를 응답 시간으로 알아내지 못하게)
const DUMMY = hashPassword("aude-dummy-password");
import { route, body, rateLimit, HttpError, ok } from "@/lib/http";
import { createSession, clientIp } from "@/lib/session";
import { recordLogin } from "@/lib/auth";
import { requireCaptcha } from "@/lib/captcha";
import { ssoRequiredFor } from "@aude/core/sso";

const Schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totp: z.string().regex(/^\d{6}$/).optional(),
  fingerprint: z.string().max(128).optional(),
  altcha: z.string().max(8000).optional(),
});

export const POST = route(async (req) => {
  const ip = await clientIp();
  await rateLimit(`login:${ip}`, 20, 900);
  const b = await body(req, Schema);
  await requireCaptcha(b.altcha);
  await rateLimit(`login-email:${b.email.toLowerCase()}`, 10, 900);
  const user = await db.query.users.findFirst({ where: eq(t.users.email, b.email.toLowerCase().trim()) });
  const good = verifyPassword(b.password, user?.passwordHash ?? DUMMY);
  if (!user?.passwordHash || !good) throw new HttpError(401, "이메일 또는 비밀번호가 올바르지 않아요.");
  // 회사가 SSO 필수를 켠 이메일은 비밀번호로 로그인할 수 없다
  if (await ssoRequiredFor(user.email)) throw new HttpError(403, "회사 정책으로 SSO 로만 로그인할 수 있어요. '회사 계정(SSO)으로 로그인'을 눌러 주세요.");
  if (user.banned) throw new HttpError(403, `이용이 제한된 계정이에요. ${user.banReason ?? ""}`);
  if (user.totpEnabled && user.totpSecret) {
    if (!b.totp) return ok({ needsTotp: true });
    await rateLimit(`totp:${user.id}`, 5, 300);
    if (!verifyTotp(decrypt(user.totpSecret), b.totp)) throw new HttpError(401, "2단계 인증 코드가 올바르지 않아요.");
  }
  await createSession(user.id);
  await recordLogin(user.id, b.fingerprint);
  return ok({ ok: true });
});
