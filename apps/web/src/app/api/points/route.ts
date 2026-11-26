import { db, t, eq, desc } from "@aude/db";
import { route, requireUser } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  const logs = await db.select().from(t.pointLogs).where(eq(t.pointLogs.userId, u.id)).orderBy(desc(t.pointLogs.createdAt)).limit(100);
  return { points: u.points, logs };
});
