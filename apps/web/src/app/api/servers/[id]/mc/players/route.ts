import { z } from "zod";
import { onlinePlayers, playerLists, playerActions } from "@aude/core/minecraft";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "players");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버가 아닙니다.");
  const [online, lists] = await Promise.all([onlinePlayers(a.server).catch(() => ({ count: 0, max: 0, players: [] as string[] })), playerLists(a.server)]);
  return { online, ...lists };
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "players");
  const b = await body(req, z.object({ action: z.enum(["kick", "ban", "pardon", "banIp", "pardonIp", "whitelistAdd", "whitelistRemove", "whitelistOn", "whitelistOff", "op", "deop"]), player: z.string().optional(), reason: z.string().max(100).optional() }));
  const s = a.server, p = b.player ?? "";
  switch (b.action) {
    case "kick": await playerActions.kick(s, p, b.reason); break;
    case "ban": await playerActions.ban(s, p, b.reason); break;
    case "pardon": await playerActions.pardon(s, p); break;
    case "banIp": await playerActions.banIp(s, p, b.reason); break;
    case "pardonIp": await playerActions.pardonIp(s, p); break;
    case "whitelistAdd": await playerActions.whitelistAdd(s, p); break;
    case "whitelistRemove": await playerActions.whitelistRemove(s, p); break;
    case "whitelistOn": await playerActions.whitelistToggle(s, true); break;
    case "whitelistOff": await playerActions.whitelistToggle(s, false); break;
    case "op": await playerActions.op(s, p); break;
    case "deop": await playerActions.deop(s, p); break;
  }
  await logActivity({ serverId: id, userId: a.user.id, action: `player.${b.action}`, meta: { player: b.player, reason: b.reason } });
  return { ok: true };
});
