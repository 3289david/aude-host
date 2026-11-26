import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { installModpack } from "@aude/core/minecraft";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const maxDuration = 300;

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "plugins");
  const { versionId } = await body(req, z.object({ versionId: z.string().min(4).max(20) }));
  const logs: string[] = [];
  const r = await installModpack(a.server, versionId, (m) => logs.push(m));
  await db.update(t.servers).set({ mcLoader: r.loader }).where(eq(t.servers.id, id));
  await logActivity({ serverId: id, userId: a.user.id, action: "modpack.install", meta: r });
  return { ...r, logs };
});
