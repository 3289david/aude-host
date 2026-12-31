import { switchedOff } from "@aude/core/switches";
import { attachReferralFromCookie } from "@/lib/referral";
import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db, t, eq, and, ne } from "@aude/db";
import { accountsUrl } from "@aude/core/env";
import { randomToken, safeEqual } from "@aude/core/security";
import { nextUrl } from "./hosts";
import { createSession, getUser, SSO_ONLY } from "./session";
import { ssoRequiredFor } from "@aude/core/sso";
import { recordLogin } from "./auth";
import { claimUnverified } from "@aude/core/accountClaim";

/** 소셜 로그인 시작: state/next 쿠키를 심고 제공자 로그인 화면으로 보낸다 */
export async function startOAuth(provider: string, next: string | null, buildUrl: (state: string) => string) {
  const state = randomToken(16);
  const jar = await cookies();
  const opt = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" };
  jar.set(`aude_${provider}_state`, state, opt);
  jar.set(`aude_${provider}_next`, nextUrl(next), opt);
  return NextResponse.redirect(buildUrl(state));
}

/** 콜백에서 state 확인. 맞으면 이동할 주소(next)를 돌려준다 */
export async function checkOAuthState(provider: string, state: string): Promise<string | null> {
  const jar = await cookies();
  const expected = jar.get(`aude_${provider}_state`)?.value ?? "";
  const next = nextUrl(jar.get(`aude_${provider}_next`)?.value);
  jar.delete(`aude_${provider}_state`);
  if (!expected || !state || !safeEqual(state, expected)) return null;
  return next;
}

export type Provider = "google" | "github" | "kakao" | "naver";
const COL = { google: "googleId", github: "githubId", kakao: "kakaoId", naver: "naverId" } as const;
type Ident = { provider: Provider; providerId: string; email: string | null; emailVerified: boolean; name: string; avatar?: string | null };

/** 소셜 계정 사진 기억하기. 프로필 사진이 비어 있으면 그 사진을 바로 쓴다 */
export async function rememberAvatar(userId: string, provider: "discord" | Provider, url: string | null | undefined) {
  if (!url) return;
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { avatar: true, oauthAvatars: true } });
  if (!u) return;
  await db.update(t.users).set({ oauthAvatars: { ...(u.oauthAvatars ?? {}), [provider]: url }, ...(u.avatar ? {} : { avatar: url }) }).where(eq(t.users.id, userId));
}

/** 제공자 계정으로 로그인. 연결된 계정 → 같은 이메일 계정에 연결 → 새 계정 순서 */
export async function finishOAuthLogin(id: Ident, next: string) {
  const col = t.users[COL[id.provider]];
  let user = await db.query.users.findFirst({ where: eq(col, id.providerId) });
  const link = { [COL[id.provider]]: id.providerId };
  // 이미 로그인한 상태(계정 → 연결)라면 지금 계정에 붙인다
  const cur = await getUser().catch(() => null);
  if (cur) {
    const other = await db.query.users.findFirst({ where: and(eq(col, id.providerId), ne(t.users.id, cur.id)), columns: { id: true } });
    if (other) return NextResponse.redirect(accountsUrl(`/account?tab=links&error=${id.provider}_taken`));
    await db.update(t.users).set(link).where(eq(t.users.id, cur.id));
    await rememberAvatar(cur.id, id.provider, id.avatar);
    return NextResponse.redirect(accountsUrl(`/account?tab=links&linked=${id.provider}`));
  }
  if (!user && id.email && id.emailVerified) {
    const byEmail = await db.query.users.findFirst({ where: eq(t.users.email, id.email.toLowerCase()) });
    if (byEmail) {
      await claimUnverified(byEmail.id); // 인증 안 된 계정이면 먼저 만든 사람의 로그인 방법을 지운다
      const [u] = await db.update(t.users).set(link).where(eq(t.users.id, byEmail.id)).returning(); user = u;
    }
  }
  if (!user) {
    if (!id.email || !id.emailVerified) return NextResponse.redirect(accountsUrl("/register?error=oauth_no_email"));
    const off = await switchedOff("signup");
    if (off) return NextResponse.redirect(accountsUrl(`/login?error=${encodeURIComponent(off)}`));
    const [created] = await db.insert(t.users).values({ email: id.email.toLowerCase(), name: id.name.slice(0, 30) || "사용자", emailVerifiedAt: new Date(), ...link }).returning();
    user = created!;
    await attachReferralFromCookie(user.id);
  }
  await rememberAvatar(user.id, id.provider, id.avatar);
  if (user.banned) return NextResponse.redirect(accountsUrl("/login?error=banned"));
  if (user.totpEnabled) return NextResponse.redirect(accountsUrl("/login?error=totp_required"));
  if (await ssoRequiredFor(user.email)) return NextResponse.redirect(accountsUrl(`/login?error=${encodeURIComponent(SSO_ONLY)}`));
  await createSession(user.id);
  await recordLogin(user.id, null, id.provider);
  return NextResponse.redirect(nextUrl(next));
}
