import { NextResponse } from "next/server";
import { appUrl } from "@aude/core/env";
import { route } from "@/lib/http";
import { startOAuth } from "@/lib/oauth";

/** 구글로 계속하기 (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET 필요) */
export const GET = route(async (req) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) return NextResponse.redirect(appUrl("/login?error=oauth_disabled"));
  return startOAuth("google", req.nextUrl.searchParams.get("next"), (state) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId, redirect_uri: appUrl("/api/auth/google/callback"), response_type: "code", scope: "openid email profile", state, prompt: "select_account",
  })}`);
});
