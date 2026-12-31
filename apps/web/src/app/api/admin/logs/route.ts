import { db, t, eq, desc, ilike, or, and, type SQL } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async (req) => {
  await requireAdminArea("settings");
  const type = req.nextUrl.searchParams.get("type") ?? "activity";
  const q = req.nextUrl.searchParams.get("q");
  if (type === "system") {
    return db.select().from(t.systemLogs).where(q ? or(ilike(t.systemLogs.message, `%${q}%`), ilike(t.systemLogs.source, `%${q}%`)) : undefined).orderBy(desc(t.systemLogs.createdAt)).limit(300);
  }
  if (type === "mod") return db.select().from(t.modLogs).orderBy(desc(t.modLogs.createdAt)).limit(300);
  const conds: SQL[] = type === "admin" ? [ilike(t.activityLogs.action, "admin.%")] : [];
  if (q) conds.push(or(ilike(t.activityLogs.action, `%${q}%`), ilike(t.users.email, `%${q}%`))!);
  const sid = req.nextUrl.searchParams.get("serverId");
  if (sid) conds.push(eq(t.activityLogs.serverId, sid));
  return db.select({ id: t.activityLogs.id, action: t.activityLogs.action, meta: t.activityLogs.meta, ip: t.activityLogs.ip, at: t.activityLogs.createdAt, user: t.users.email, serverId: t.activityLogs.serverId })
    .from(t.activityLogs).leftJoin(t.users, eq(t.users.id, t.activityLogs.userId)).where(conds.length ? and(...conds) : undefined).orderBy(desc(t.activityLogs.createdAt)).limit(300);
});
