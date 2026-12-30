import { assertOn } from "@aude/core/switches";
import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { hashPassword } from "@aude/core/security";
import { route, body, bad, rateLimit, ok } from "@/lib/http";
import { createSession, clientIp, SSO_ONLY } from "@/lib/session";
import { ssoRequiredFor } from "@aude/core/sso";
import { sendVerifyEmail, recordLogin } from "@/lib/auth";
import { attachReferralFromCookie } from "@/lib/referral";
import { requireCaptcha } from "@/lib/captcha";
import { isDemo, DEMO_POINTS } from "@aude/core/demo";

const Schema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8, "비밀번호는 8자 이상").max(200),
  name: z.string().min(2).max(30),
  fingerprint: z.string().max(128).optional(),
  altcha: z.string().max(8000).optional(),
  agree: z.literal(true, { errorMap: () => ({ message: "약관에 동의해야 해요." }) }),
});

export const POST = route(async (req) => {
  await rateLimit(`register:${await clientIp()}`, 5, 3600);
  await assertOn("signup");
  const b = await body(req, Schema);
  await requireCaptcha(b.altcha);
  const email = b.email.toLowerCase().trim();
  if (await ssoRequiredFor(email)) throw bad(SSO_ONLY);
  if (await db.query.users.findFirst({ where: eq(t.users.email, email) })) throw bad("이미 가입된 이메일이에요.");
  const [user] = await db
    .insert(t.users)
    // 데모는 메일 · 휴대폰 인증 없이 바로 쓰고, 체험 포인트를 준다
    .values({ email, name: b.name.trim(), passwordHash: hashPassword(b.password), ...(isDemo() ? { emailVerifiedAt: new Date(), phoneVerifiedAt: new Date(), points: DEMO_POINTS } : {}) })
    .returning();
  if (!user) throw new Error("가입 실패");
  await attachReferralFromCookie(user.id);
  if (!isDemo()) await sendVerifyEmail(user).catch((e) => console.error("[register] 인증메일 실패", e));
  await createSession(user.id);
  await recordLogin(user.id, b.fingerprint, "register");
  return ok({ ok: true, needsVerification: !isDemo() });
});
