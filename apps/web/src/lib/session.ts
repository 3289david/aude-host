import "server-only";
import { cookies, headers } from "next/headers";
import { db, t, eq, and, gt } from "@aude/db";
import { randomToken, sha256 } from "@aude/core/security";
import { ssoRequiredFor } from "@aude/core/sso";
import { endSession } from "@aude/core/identity";
import { sessionExpired } from "@aude/core/workspaces";

/** 데모는 실제 서비스(.audest.kr)의 로그인 쿠키와 섞이지 않게 이름을 바꾼다 (SESSION_COOKIE_NAME) */
export const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME || "aude_session";
const SESSION_DAYS = 30;

export type SessionUser = typeof t.users.$inferSelect;

export async function clientIp(): Promise<string> {
  const h = await headers();
  // cf-connecting-ip 는 Cloudflare 가 덮어써서 믿을 수 있다. x-forwarded-for 의 앞쪽 값은 손님이 마음대로 넣을 수 있으니
  // 우리 프록시가 맨 끝에 붙인 값을 쓴다 (레이트리밋 우회 방지)
  const xff = h.get("x-forwarded-for")?.split(",").map((x) => x.trim()).filter(Boolean);
  return h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? xff?.[xff.length - 1] ?? "0.0.0.0";
}

/** audest.kr 와 dash.audest.kr 가 같은 로그인을 보도록 쿠키를 상위 도메인에 둔다  */
export function cookieDomain(): string | undefined {
  if (process.env.COOKIE_DOMAIN) return process.env.COOKIE_DOMAIN;
  try {
    const mk = new URL(process.env.MARKETING_URL ?? "").hostname, app = new URL(process.env.APP_URL ?? "").hostname;
    if (mk && app.endsWith(`.${mk}`)) return mk;
  } catch { /* 설정 없음 */ }
  return undefined;
}

export const SSO_ONLY = "회사 정책으로 SSO 로만 로그인할 수 있어요. '회사 계정(SSO)으로 로그인'을 눌러 주세요.";
/** via: 회사 SSO 로 들어온 것이면 "sso". 회사가 SSO 필수를 켠 이메일은 다른 길(비밀번호 · 소셜 · 패스키 · 인증서)로 로그인할 수 없다 */
export async function createSession(userId: string, via?: "sso") {
  if (via !== "sso") {
    const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { email: true } });
    if (u && (await ssoRequiredFor(u.email))) throw new Error(SSO_ONLY);
  }
  const token = randomToken(32);
  const h = await headers();
  await db.insert(t.sessions).values({
    tokenHash: sha256(token),
    userId,
    ip: await clientIp(),
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86400_000),
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    domain: cookieDomain(),
    maxAge: SESSION_DAYS * 86400,
  });
}

/** 지금 로그인한 세션 (다른 서비스 로그인에 "언제 로그인했는지" 를 알려 줄 때) */
export async function currentSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return (await db.query.sessions.findFirst({ where: and(eq(t.sessions.tokenHash, sha256(token)), gt(t.sessions.expiresAt, new Date())), columns: { id: true, createdAt: true } })) ?? null;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const gone = await db.delete(t.sessions).where(eq(t.sessions.tokenHash, sha256(token))).returning({ id: t.sessions.id });
    // Audest 로 로그인한 다른 서비스에서도 함께 로그아웃
    await endSession(gone.map((x) => x.id)).catch((e) => console.error("[logout]", e));
  }
  jar.delete(SESSION_COOKIE);
  const domain = cookieDomain();
  if (domain) jar.set(SESSION_COOKIE, "", { path: "/", domain, maxAge: 0 });
}

export async function getUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await db
    .select({ user: t.users, sid: t.sessions.id, seen: t.sessions.lastSeenAt, created: t.sessions.createdAt })
    .from(t.sessions)
    .innerJoin(t.users, eq(t.users.id, t.sessions.userId))
    .where(and(eq(t.sessions.tokenHash, sha256(token)), gt(t.sessions.expiresAt, new Date())))
    .limit(1);
  const r = rows[0];
  const u = r?.user ?? null;
  if (u?.banned) return null;
  // 기업 세션 정책 (로그인 유지 시간 · 자동 로그아웃)
  if (r && await sessionExpired(r.user.id, { createdAt: r.created, lastSeenAt: r.seen })) {
    const gone = await db.delete(t.sessions).where(eq(t.sessions.id, r.sid)).returning({ id: t.sessions.id });
    await endSession(gone.map((x) => x.id)).catch(() => undefined);
    return null;
  }
  // 로그인 기기 목록용: 5분에 한 번만 '마지막 사용'을 적는다 (기다리지 않음)
  if (r && (!r.seen || Date.now() - r.seen.getTime() > 5 * 60_000)) {
    void clientIp().then((ip) => db.update(t.sessions).set({ lastSeenAt: new Date(), ip }).where(eq(t.sessions.id, r.sid))).catch(() => undefined);
  }
  return u;
}

/** 지금 이 브라우저의 세션 (기기 목록에서 '이 기기' 표시 · 다른 기기 모두 로그아웃) */
export async function currentSessionHash(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? sha256(token) : null;
}
