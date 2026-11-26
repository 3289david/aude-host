import "server-only";
import { headers } from "next/headers";
import { db, t, eq, and, ne, inArray, gt, isNull } from "@aude/db";
import { randomToken, sha256 } from "@aude/core/security";
import { sendMail, button } from "@aude/core/mail";
import { appUrl } from "@aude/core/env";
import { notify } from "@aude/core/discord";
import { clientIp } from "./session";

export async function issueEmailToken(userId: string, type: "VERIFY" | "RESET") {
  const token = randomToken(32);
  await db.insert(t.emailTokens).values({
    tokenHash: sha256(token),
    type,
    userId,
    expiresAt: new Date(Date.now() + (type === "VERIFY" ? 48 : 1) * 3600_000),
  });
  return token;
}

export async function sendVerifyEmail(user: { id: string; email: string; name: string }) {
  const token = await issueEmailToken(user.id, "VERIFY");
  await sendMail(user.email, "이메일 인증", `${user.name} 님, 이메일을 인증해 주세요.${button(appUrl(`/api/auth/verify-email?token=${token}`), "인증하기")}`);
}

export async function sendResetEmail(user: { id: string; email: string }) {
  const token = await issueEmailToken(user.id, "RESET");
  await sendMail(user.email, "비밀번호 재설정", `1시간 안에 재설정하세요. 요청한 적이 없다면 무시하세요.${button(appUrl(`/reset-password?token=${token}`), "재설정")}`);
}

export async function consumeEmailToken(token: string, type: "VERIFY" | "RESET") {
  const [row] = await db
    .update(t.emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(t.emailTokens.tokenHash, sha256(token)), eq(t.emailTokens.type, type), isNull(t.emailTokens.usedAt), gt(t.emailTokens.expiresAt, new Date())))
    .returning();
  return row ?? null;
}

/** 로그인 기록 + 대체계정(알트) 탐지: 같은 IP/브라우저 지문으로 다른 계정이 로그인한 적이 있으면 관리자 알림 */
export async function recordLogin(userId: string, fingerprint?: string | null) {
  const ip = await clientIp();
  const h = await headers();
  await db.insert(t.loginEvents).values({ userId, ip, fingerprint: fingerprint?.slice(0, 128) ?? null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null });
  const conds = [eq(t.loginEvents.ip, ip)];
  const byIp = await db.selectDistinct({ userId: t.loginEvents.userId }).from(t.loginEvents).where(and(conds[0]!, ne(t.loginEvents.userId, userId))).limit(10);
  const byFp = fingerprint
    ? await db.selectDistinct({ userId: t.loginEvents.userId }).from(t.loginEvents).where(and(eq(t.loginEvents.fingerprint, fingerprint), ne(t.loginEvents.userId, userId))).limit(10)
    : [];
  const others = [...new Set([...byIp, ...byFp].map((r) => r.userId))];
  if (others.length > 0) {
    const us = await db.select({ email: t.users.email }).from(t.users).where(inArray(t.users.id, others));
    const me = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
    await notify("admin", "대체계정 의심", `${me?.email} 와 같은 ${byFp.length ? "브라우저 지문" : "IP"}를 쓴 계정: ${us.map((u) => u.email).join(", ")}`);
  }
}
