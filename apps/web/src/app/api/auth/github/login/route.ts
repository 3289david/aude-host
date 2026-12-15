import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { accountsUrl } from "@aude/core/env";
import { route } from "@/lib/http";
import { startOAuth } from "@/lib/oauth";

/**
 * GitHub 로 계속하기 (로그인용).
 * GitHub OAuth 앱은 콜백 주소가 하나라서 배포 연결과 같은 /api/auth/github/callback 을 쓰고, 쿠키로 로그인인지 구분한다.
 */
export const GET = route(async (req) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId || !process.env.GITHUB_CLIENT_SECRET) return NextResponse.redirect(accountsUrl("/login?error=oauth_disabled"));
  (await cookies()).set("aude_gh_mode", "login", { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" });
  return startOAuth("github", req.nextUrl.searchParams.get("next"), (state) => `https://github.com/login/oauth/authorize?${new URLSearchParams({
    client_id: clientId, redirect_uri: accountsUrl("/api/auth/github/callback"), scope: "read:user user:email", state,
  })}`);
});
