import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { env, accountsUrl } from "@aude/core/env";
import { randomToken } from "@aude/core/security";
import { route, requireServer } from "@/lib/http";

/**
 * 내 디스코드 서버에 Audest 봇 넣기 (한 번에 연결까지).
 * 디스코드에서 서버를 고르고 승인하면 /api/auth/discord/callback 으로 돌아와 그 디스코드와 이 서버를 잇는다.
 */
export const GET = route(async (req) => {
  const id = req.nextUrl.searchParams.get("server") ?? "";
  await requireServer(id, "settings");
  const state = `g${randomToken(16)}`;
  const jar = await cookies();
  jar.set("aude_guild_state", `${state}|${id}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  // ViewChannel | SendMessages | EmbedLinks | ReadMessageHistory | ManageWebhooks | UseApplicationCommands
  const perms = (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n) | (1n << 29n) | (1n << 31n);
  const p = new URLSearchParams({
    client_id: env("DISCORD_CLIENT_ID"),
    scope: "bot applications.commands",
    permissions: perms.toString(),
    response_type: "code",
    redirect_uri: accountsUrl("/api/auth/discord/callback"),
    state,
  });
  return NextResponse.redirect(`https://discord.com/oauth2/authorize?${p}`);
});
