import { pteroClient } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { route, requireServer } from "@/lib/http";

type P = { id: string; sid: string };

export const POST = route<P>(async (_req, { id, sid }) => {
  const a = await requireServer(id, "schedules");
  await pteroClient.executeSchedule(a.server.pteroIdentifier!, Number(sid));
  await logActivity({ serverId: id, userId: a.user.id, action: "schedule.execute", meta: { sid } });
  return { ok: true };
});

export const DELETE = route<P>(async (_req, { id, sid }) => {
  const a = await requireServer(id, "schedules");
  await pteroClient.deleteSchedule(a.server.pteroIdentifier!, Number(sid));
  await logActivity({ serverId: id, userId: a.user.id, action: "schedule.delete", meta: { sid } });
  return { ok: true };
});
