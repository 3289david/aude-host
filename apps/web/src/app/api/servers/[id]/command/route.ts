import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "console.write");
  const { command } = await body(req, z.object({ command: z.string().min(1).max(1000) }));
  const r = await ops.command(a.server, command);
  await logActivity({ serverId: id, userId: a.user.id, action: "console.command", meta: { command } });
  return { ok: true, result: r ?? null };
});
