import { z } from "zod";
import { onlinePlayers, playerLists } from "@aude/core/minecraft";
import { playerAct } from "@aude/core/mcPlayers";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "players");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버가 아니에요.");
  const [online, lists] = await Promise.all([onlinePlayers(a.server).catch(() => ({ count: 0, max: 0, players: [] as string[] })), playerLists(a.server)]);
  return { online, ...lists };
});

/** 켜져 있으면 바로, 꺼져 있으면 목록 파일에 적는다 (live 로 알려 준다) */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "players");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버가 아니에요.");
  const b = await body(req, z.object({ action: z.enum(["kick", "ban", "pardon", "banIp", "pardonIp", "whitelistAdd", "whitelistRemove", "whitelistOn", "whitelistOff", "op", "deop"]), player: z.string().max(45).optional(), reason: z.string().max(100).optional() }));
  const r = await playerAct(a.server, b.action, b.player, b.reason);
  await logActivity({ serverId: id, userId: a.user.id, action: `player.${b.action}`, meta: { player: b.player, reason: b.reason } });
  return { ok: true, ...r };
});
