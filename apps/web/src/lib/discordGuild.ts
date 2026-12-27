import "server-only";
import { NextResponse } from "next/server";
import type { cookies } from "next/headers";
import { db, t } from "@aude/db";
import { env, accountsUrl, appUrl } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { logActivity } from "@aude/core/activity";
import { requireServer } from "@/lib/http";

type Jar = Awaited<ReturnType<typeof cookies>>;

/** 봇 초대에서 돌아왔을 때: 고른 디스코드 서버와 내 서버를 잇는다 */
export async function guildCallback(jar: Jar, state: string, code: string) {
  const saved = jar.get("aude_guild_state")?.value ?? "";
  jar.delete("aude_guild_state");
  const [want, serverId] = saved.split("|");
  if (!want || !serverId || !safeEqual(state, want)) return NextResponse.redirect(appUrl("/servers?error=discord_state"));
  const back = (q: string) => NextResponse.redirect(appUrl(`/servers/${serverId}?tab=discord&${q}`));
  if (!code) return back("discord=cancel");
  const a = await requireServer(serverId, "settings");
  const res = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("DISCORD_CLIENT_ID"), client_secret: env("DISCORD_CLIENT_SECRET"), grant_type: "authorization_code", code, redirect_uri: accountsUrl("/api/auth/discord/callback") }),
  });
  const tok = (await res.json().catch(() => ({}))) as { guild?: { id: string; name: string } };
  const guild = tok.guild ?? null;
  if (!guild) return back("discord=fail");
  await db.insert(t.discordGuildLinks).values({ guildId: guild.id, guildName: guild.name, serverId, addedBy: a.user.id })
    .onConflictDoUpdate({ target: [t.discordGuildLinks.guildId, t.discordGuildLinks.serverId], set: { guildName: guild.name } });
  await logActivity({ serverId, userId: a.user.id, action: "discord.linked", meta: { guild: guild.name, via: "invite" } });
  return back("discord=linked");
}
