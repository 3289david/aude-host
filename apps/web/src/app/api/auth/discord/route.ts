import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { env, accountsUrl } from "@aude/core/env";
import { randomToken } from "@aude/core/security";
import { nextUrl } from "@/lib/hosts";
import { route } from "@/lib/http";

export const GET = route(async (req) => {
  const state = randomToken(16);
  const jar = await cookies();
  jar.set("aude_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  jar.set("aude_oauth_next", nextUrl(req.nextUrl.searchParams.get("next")), { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" });
  const p = new URLSearchParams({
    client_id: env("DISCORD_CLIENT_ID"),
    redirect_uri: accountsUrl("/api/auth/discord/callback"),
    response_type: "code",
    scope: "identify email guilds.join",
    state,
    prompt: "none",
  });
  return NextResponse.redirect(`https://discord.com/oauth2/authorize?${p}`);
});
