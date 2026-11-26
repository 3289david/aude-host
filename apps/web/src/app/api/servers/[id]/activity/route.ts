import { db, t, eq, desc } from "@aude/db";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "view");
  return db.select({ id: t.activityLogs.id, action: t.activityLogs.action, meta: t.activityLogs.meta, at: t.activityLogs.createdAt, user: t.users.name })
    .from(t.activityLogs).leftJoin(t.users, eq(t.users.id, t.activityLogs.userId))
    .where(eq(t.activityLogs.serverId, id)).orderBy(desc(t.activityLogs.createdAt)).limit(200);
});
