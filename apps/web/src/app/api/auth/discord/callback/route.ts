import { switchedOff } from "@aude/core/switches";
import { attachReferralFromCookie } from "@/lib/referral";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db, t, eq } from "@aude/db";
import { env, accountsUrl } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { nextUrl } from "@/lib/hosts";
import { route } from "@/lib/http";
import { getUser, createSession } from "@/lib/session";
import { SSO_ONLY } from "@/lib/session";
import { ssoRequiredFor } from "@aude/core/sso";
import { recordLogin } from "@/lib/auth";
import { claimUnverified } from "@aude/core/accountClaim";
import { rememberAvatar } from "@/lib/oauth";
import { guildCallback } from "@/lib/discordGuild";

type DUser = { id: string; username: string; global_name: string | null; email: string | null; verified: boolean; avatar: string | null };

export const GET = route(async (req) => {
  const jar = await cookies();
  const state = req.nextUrl.searchParams.get("state") ?? "";
  const code = req.nextUrl.searchParams.get("code") ?? "";
  // 봇 초대(내 디스코드 서버에 넣기)에서 돌아온 경우
  if (state && jar.get("aude_guild_state")?.value.startsWith(`${state}|`)) return guildCallback(jar, state, code);
  const expected = jar.get("aude_oauth_state")?.value ?? "";
  const next = nextUrl(jar.get("aude_oauth_next")?.value);
  jar.delete("aude_oauth_state");
  if (!code || !expected || !safeEqual(state, expected)) return NextResponse.redirect(accountsUrl("/login?error=oauth_state"));

  const tokenRes = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("DISCORD_CLIENT_ID"),
      client_secret: env("DISCORD_CLIENT_SECRET"),
      grant_type: "authorization_code",
      code,
      redirect_uri: accountsUrl("/api/auth/discord/callback"),
    }),
  });
  const tok = (await tokenRes.json()) as { access_token?: string };
  if (!tok.access_token) return NextResponse.redirect(accountsUrl("/login?error=oauth_token"));
  const du = (await (await fetch("https://discord.com/api/v10/users/@me", { headers: { Authorization: `Bearer ${tok.access_token}` } })).json()) as DUser;

  // 길드 자동 참여 (guilds.join)
  if (process.env.DISCORD_GUILD_ID && process.env.DISCORD_BOT_TOKEN) {
    await fetch(`https://discord.com/api/v10/guilds/${process.env.DISCORD_GUILD_ID}/members/${du.id}`, {
      method: "PUT",
      headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: tok.access_token }),
    }).catch(() => undefined);
  }

  const pic = du.avatar ? `https://cdn.discordapp.com/avatars/${du.id}/${du.avatar}.png?size=256` : null;
  const current = await getUser();
  const owner = await db.query.users.findFirst({ where: eq(t.users.discordId, du.id) });

  if (current) {
    if (owner && owner.id !== current.id) return NextResponse.redirect(accountsUrl("/account?error=discord_taken"));
    await db.update(t.users).set({ discordId: du.id, discordUsername: du.username }).where(eq(t.users.id, current.id));
    await rememberAvatar(current.id, "discord", pic);
    return NextResponse.redirect(accountsUrl("/account?linked=discord"));
  }

  let user = owner;
  if (!user && du.email && du.verified) {
    const byEmail = await db.query.users.findFirst({ where: eq(t.users.email, du.email.toLowerCase()) });
    if (byEmail) {
      await claimUnverified(byEmail.id); // 인증 안 된 계정이면 먼저 만든 사람의 로그인 방법을 지운다
      [user] = await db.update(t.users).set({ discordId: du.id, discordUsername: du.username }).where(eq(t.users.id, byEmail.id)).returning();
    }
  }
  if (!user) {
    if (!du.email || !du.verified) return NextResponse.redirect(accountsUrl("/register?error=discord_no_email"));
    const off = await switchedOff("signup");
    if (off) return NextResponse.redirect(accountsUrl(`/login?error=${encodeURIComponent(off)}`));
    const [created] = await db
      .insert(t.users)
      .values({ email: du.email.toLowerCase(), name: (du.global_name ?? du.username).slice(0, 30), discordId: du.id, discordUsername: du.username, emailVerifiedAt: new Date() })
      .returning();
    user = created!;
    await attachReferralFromCookie(user.id);
  }
  await rememberAvatar(user.id, "discord", pic);
  if (user.banned) return NextResponse.redirect(accountsUrl("/login?error=banned"));
  if (user.totpEnabled) return NextResponse.redirect(accountsUrl("/login?error=totp_required"));
  if (await ssoRequiredFor(user.email)) return NextResponse.redirect(accountsUrl(`/login?error=${encodeURIComponent(SSO_ONLY)}`));
  await createSession(user.id);
  await recordLogin(user.id, null, "discord");
  return NextResponse.redirect(nextUrl(next));
});
