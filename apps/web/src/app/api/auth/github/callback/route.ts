import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db, t, eq, and, ne } from "@aude/db";
import { accountsUrl } from "@aude/core/env";
import { githubExchange, saveGithubConnection } from "@aude/core/github";
import { safeEqual } from "@aude/core/security";
import { route, requireUser } from "@/lib/http";
import { checkOAuthState, finishOAuthLogin, rememberAvatar } from "@/lib/oauth";

export const GET = route(async (req) => {
  const jar = await cookies();
  const state = req.nextUrl.searchParams.get("state") ?? "";
  const code = req.nextUrl.searchParams.get("code") ?? "";

  // 1) "GitHub 로 계속하기" (로그인)
  if (jar.get("aude_gh_mode")?.value === "login") {
    jar.delete("aude_gh_mode");
    const next = await checkOAuthState("github", state);
    if (!next || !code) return NextResponse.redirect(accountsUrl("/login?error=oauth_state"));
    const conn = await githubExchange(code).catch(() => null);
    if (!conn) return NextResponse.redirect(accountsUrl("/login?error=oauth_token"));
    const emails = (await (await fetch("https://api.github.com/user/emails", { headers: { Authorization: `Bearer ${conn.token}`, Accept: "application/vnd.github+json" } })).json().catch(() => [])) as { email: string; primary: boolean; verified: boolean }[];
    const primary = Array.isArray(emails) ? emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified) : undefined;
    return finishOAuthLogin({ provider: "github", providerId: conn.id, email: primary?.email ?? null, emailVerified: !!primary, name: conn.login, avatar: `https://avatars.githubusercontent.com/u/${conn.id}?s=256` }, next);
  }

  // 2) 계정 설정의 GitHub 연결 (배포용)
  const u = await requireUser();
  const expected = jar.get("aude_gh_state")?.value ?? "";
  jar.delete("aude_gh_state");
  if (!code || !expected || !safeEqual(state, expected)) return NextResponse.redirect(accountsUrl("/account?tab=links&error=github_state"));
  const conn = await githubExchange(code);
  const other = await db.query.users.findFirst({ where: and(eq(t.users.githubId, conn.id), ne(t.users.id, u.id)) });
  if (other) return NextResponse.redirect(accountsUrl("/account?tab=links&error=github_taken"));
  await saveGithubConnection(u.id, conn);
  await rememberAvatar(u.id, "github", `https://avatars.githubusercontent.com/u/${conn.id}?s=256`);
  return NextResponse.redirect(accountsUrl("/account?tab=links&linked=github"));
});
