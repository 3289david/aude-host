import { z } from "zod";
import { getMotd, setMotd, getProperty, setProperty } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "settings");
  return { motd: await getMotd(a.server), maxPlayers: Number((await getProperty(a.server, "max-players")) ?? 20) };
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, z.object({ motd: z.string().max(300), maxPlayers: z.number().int().min(1).max(1000).optional() }));
  await setMotd(a.server, b.motd);
  if (b.maxPlayers) await setProperty(a.server, "max-players", String(b.maxPlayers));
  await logActivity({ serverId: id, userId: a.user.id, action: "mc.motd" });
  return { ok: true };
});
