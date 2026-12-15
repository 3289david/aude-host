import { NextResponse } from "next/server";
import { accountsUrl } from "@aude/core/env";
import { route } from "@/lib/http";
import { checkOAuthState, finishOAuthLogin } from "@/lib/oauth";

export const GET = route(async (req) => {
  const sp = req.nextUrl.searchParams;
  const next = await checkOAuthState("google", sp.get("state") ?? "");
  const code = sp.get("code");
  if (!next || !code) return NextResponse.redirect(accountsUrl("/login?error=oauth_state"));
  const tok = (await (await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", code, grant_type: "authorization_code", redirect_uri: accountsUrl("/api/auth/google/callback") }),
  })).json()) as { access_token?: string };
  if (!tok.access_token) return NextResponse.redirect(accountsUrl("/login?error=oauth_token"));
  const me = (await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } })).json()) as { sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string };
  if (!me.sub) return NextResponse.redirect(accountsUrl("/login?error=oauth_token"));
  return finishOAuthLogin({ provider: "google", providerId: me.sub, email: me.email ?? null, emailVerified: !!me.email_verified, name: me.name ?? me.email?.split("@")[0] ?? "", avatar: me.picture }, next);
});
