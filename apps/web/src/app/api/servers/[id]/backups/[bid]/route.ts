import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

type P = { id: string; bid: string };

export const GET = route<P>(async (_req, { id, bid }) => {
  const a = await requireServer(id, "backups");
  return { url: await ops.backups.downloadUrl(a.server, bid) };
});

export const POST = route<P>(async (req, { id, bid }) => {
  const a = await requireServer(id, "backups");
  const { action } = await body(req, z.object({ action: z.enum(["lock", "restore"]) }));
  if (action === "lock") await ops.backups.toggleLock(a.server, bid);
  else {
    await ops.power(a.server, "kill").catch(() => undefined);
    await ops.backups.restore(a.server, bid);
  }
  await logActivity({ serverId: id, userId: a.user.id, action: `backup.${action}`, meta: { backup: bid } });
  return { ok: true };
});

export const DELETE = route<P>(async (_req, { id, bid }) => {
  const a = await requireServer(id, "backups");
  await ops.backups.remove(a.server, bid);
  await logActivity({ serverId: id, userId: a.user.id, action: "backup.delete", meta: { backup: bid } });
  return { ok: true };
});
