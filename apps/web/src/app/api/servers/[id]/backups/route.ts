import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "backups");
  return ops.backups.list(a.server);
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "backups");
  const b = await body(req, z.object({ name: z.string().max(100).optional() }));
  await ops.backups.create(a.server, b.name);
  await logActivity({ serverId: id, userId: a.user.id, action: "backup.create", meta: { name: b.name } });
  return { ok: true };
});
