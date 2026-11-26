import { pteroClient } from "@aude/core/pterodactyl";
import { route, requireServer } from "@/lib/http";

export const DELETE = route<{ id: string; sid: string; tid: string }>(async (_req, { id, sid, tid }) => {
  const a = await requireServer(id, "schedules");
  await pteroClient.deleteTask(a.server.pteroIdentifier!, Number(sid), Number(tid));
  return { ok: true };
});
