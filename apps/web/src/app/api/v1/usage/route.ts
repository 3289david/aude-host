import { db, t, eq, and, ne, count } from "@aude/db";
import { route, apiTokenUser } from "@/lib/http";

/** 계정 사용량 요약 */
export const GET = route(async (req) => {
  const { user, token } = await apiTokenUser(req, "usage:read");
  const [n] = await db.select({ n: count() }).from(t.servers).where(and(token.workspaceId ? eq(t.servers.workspaceId, token.workspaceId) : eq(t.servers.ownerId, user.id), ne(t.servers.status, "DELETED")));
  // 회사 토큰은 소유자 개인 포인트를 보여 주지 않는다
  return { data: { servers: n?.n ?? 0, ...(token.workspaceId ? {} : { points: user.points }) } };
});
