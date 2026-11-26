import { db, t, eq, and, ne, count } from "@aude/db";
import { route, apiTokenUser } from "@/lib/http";

/** 계정 사용량 요약 */
export const GET = route(async (req) => {
  const { user } = await apiTokenUser(req, "usage:read");
  const [n] = await db.select({ n: count() }).from(t.servers).where(and(eq(t.servers.ownerId, user.id), ne(t.servers.status, "DELETED")));
  return { data: { servers: n?.n ?? 0, points: user.points } };
});
