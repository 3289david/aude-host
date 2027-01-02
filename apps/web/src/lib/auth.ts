import "server-only";
import { domainJoin } from "@aude/core/enterprise";
import { headers } from "next/headers";
import { db, t, eq, and, ne, inArray, gt, isNull } from "@aude/db";
import { randomToken, sha256 } from "@aude/core/security";
import { sendMail, buttonWithLink, escapeHtml } from "@aude/core/mail";
import { accountsUrl } from "@aude/core/env";
import { notify } from "@aude/core/discord";
import { clientIp } from "./session";
import { notices } from "@aude/core/notices";
import { deviceLine } from "./device";

export async function issueEmailToken(userId: string, type: "VERIFY" | "RESET" | "MAGIC") {
  const token = randomToken(32);
  await db.insert(t.emailTokens).values({
    tokenHash: sha256(token),
    type,
    userId,
    expiresAt: new Date(Date.now() + (type === "VERIFY" ? 48 * 60 : type === "RESET" ? 60 : 10) * 60_000),
  });
  return token;
}

export async function sendVerifyEmail(user: { id: string; email: string; name: string }) {
  const token = await issueEmailToken(user.id, "VERIFY");
  await sendMail(user.email, "이메일을 인증해 주세요", `${escapeHtml(user.name)}님, 반가워요. 아래 버튼을 누르면 이메일 인증이 끝나요. 버튼은 48시간 동안 쓸 수 있어요.${buttonWithLink(accountsUrl(`/api/auth/verify-email?token=${token}`), "이메일 인증하기")}`, { art: "welcome" });
}

export async function sendResetEmail(user: { id: string; email: string }) {
  const token = await issueEmailToken(user.id, "RESET");
  await sendMail(user.email, "비밀번호를 다시 정해 주세요", `아래 버튼을 눌러 새 비밀번호를 정해 주세요. 버튼은 1시간 동안 쓸 수 있어요. 요청한 적이 없다면 이 메일은 무시해도 돼요.${buttonWithLink(accountsUrl(`/reset-password?token=${token}`), "새 비밀번호 정하기")}`, { art: "secure" });
}

export async function consumeEmailToken(token: string, type: "VERIFY" | "RESET" | "MAGIC") {
  const [row] = await db
    .update(t.emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(t.emailTokens.tokenHash, sha256(token)), eq(t.emailTokens.type, type), isNull(t.emailTokens.usedAt), gt(t.emailTokens.expiresAt, new Date())))
    .returning();
  return row ?? null;
}

/** 로그인 기록 + 대체계정(알트) 탐지: 같은 IP/브라우저 지문으로 다른 계정이 로그인한 적이 있으면 관리자 알림 */
export async function recordLogin(userId: string, fingerprint?: string | null, method = "password") {
  const ip = await clientIp();
  const h = await headers();
  // 기록을 남기기 전에 아는 기기인지 본다 (메일은 기다리지 않는다)
  await newDeviceAlert(userId, ip, fingerprint ?? null, h.get("user-agent")).catch(() => undefined);
  // 회사 도메인 자동 가입 (기다리지 않는다)
  void db.query.users.findFirst({ where: eq(t.users.id, userId) }).then((u) => u && domainJoin(u)).catch(() => undefined);
  await db.insert(t.loginEvents).values({ userId, ip, method, fingerprint: fingerprint?.slice(0, 128) ?? null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null });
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

/**
 * 처음 보는 기기로 로그인하면 본인에게 메일. 같은 브라우저(지문)나, 지문이 없으면 같은 IP · 같은 브라우저 종류로 로그인한 적이 있으면 아는 기기.
 * 처음 가입한 날의 로그인과, 알림을 끈 사람은 보내지 않는다.
 */
async function newDeviceAlert(userId: string, ip: string, fingerprint: string | null, ua: string | null) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!u || u.deletedAt || (!u.loginAlerts && (!u.discordId || u.mailPrefs?.login_dm === false))) return;
  const before = await db.select({ ip: t.loginEvents.ip, fp: t.loginEvents.fingerprint, ua: t.loginEvents.userAgent }).from(t.loginEvents)
    .where(eq(t.loginEvents.userId, userId)).limit(500);
  if (before.length === 0) return; // 가입하며 처음 로그인
  const line = deviceLine(ua);
  const known = before.some((e) => (fingerprint && e.fp === fingerprint) || (e.ip === ip && deviceLine(e.ua) === line));
  if (known) return;
  void notices.newLogin(u, { ip, device: line, at: new Date() });
}
