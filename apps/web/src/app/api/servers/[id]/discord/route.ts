import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { accountsUrl } from "@aude/core/env";
import { route, requireServer, body } from "@/lib/http";

/** 봇 초대 링크 (관리 · 채팅 · 웹훅 권한) */
function invite() {
  const id = process.env.DISCORD_CLIENT_ID;
  if (!id) return null;
  // ViewChannel | SendMessages | EmbedLinks | ReadMessageHistory | ManageWebhooks | UseApplicationCommands
  const perms = (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n) | (1n << 29n) | (1n << 31n);
  return `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot%20applications.commands&permissions=${perms}`;
}

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "view");
  const links = await db.select({ id: t.discordGuildLinks.id, guildName: t.discordGuildLinks.guildName, chat: t.discordGuildLinks.chatChannelId, opRole: t.discordGuildLinks.opRoleId, createdAt: t.discordGuildLinks.createdAt })
    .from(t.discordGuildLinks).where(eq(t.discordGuildLinks.serverId, id));
  // 한 번에 초대 + 연결 (디스코드에서 서버만 고르면 끝)
  const connect = process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET ? accountsUrl(`/api/auth/discord/guild?server=${id}`) : null;
  return { invite: invite(), connect, links: links.map((l) => ({ ...l, chat: !!l.chat, opRole: !!l.opRole })) };
});

/** 연결 끊기 */
export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, z.object({ linkId: z.string() }));
  await db.delete(t.discordGuildLinks).where(and(eq(t.discordGuildLinks.id, b.linkId), eq(t.discordGuildLinks.serverId, id)));
  await logActivity({ serverId: id, userId: a.user.id, action: "discord.unlinked" });
  return { ok: true };
});
