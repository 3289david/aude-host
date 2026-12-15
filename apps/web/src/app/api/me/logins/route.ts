import { db, t, eq, desc } from "@aude/db";
import { route, requireUser } from "@/lib/http";
import { deviceLine } from "@/lib/device";

/** 최근 로그인 기록 */
export const GET = route(async () => {
  const u = await requireUser();
  const rows = await db.select().from(t.loginEvents).where(eq(t.loginEvents.userId, u.id)).orderBy(desc(t.loginEvents.createdAt)).limit(30);
  return rows.map((r) => ({ id: r.id, at: r.createdAt, ip: r.ip, device: deviceLine(r.userAgent), method: r.method }));
});
