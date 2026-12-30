import { db, t, eq, or, ilike, desc } from "@aude/db";
import { hasAdminArea } from "@aude/core/permissions";
import { route, requireAdmin } from "@/lib/http";

/** 회원 · 서버 · 주문 · 문의를 한 번에 찾는다. 맡은 영역의 결과만 */
export const GET = route(async (req) => {
  const u = await requireAdmin(), q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return { users: [], servers: [], orders: [], tickets: [] };
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const [users, servers, billing, support] = await Promise.all((["users", "servers", "billing", "support"] as const).map((a) => hasAdminArea(u, a)));
  const [us, ss, os, ts] = await Promise.all([
    users ? db.select({ id: t.users.id, title: t.users.name, sub: t.users.email }).from(t.users).where(or(ilike(t.users.email, like), ilike(t.users.name, like), ilike(t.users.discordUsername, like), eq(t.users.discordId, q), eq(t.users.id, q))).orderBy(desc(t.users.createdAt)).limit(6) : [],
    servers ? db.select({ id: t.servers.id, title: t.servers.name, sub: t.users.email }).from(t.servers).innerJoin(t.users, eq(t.users.id, t.servers.ownerId)).where(or(ilike(t.servers.name, like), ilike(t.users.email, like), eq(t.servers.id, q), eq(t.servers.pteroIdentifier, q))).orderBy(desc(t.servers.createdAt)).limit(6) : [],
    billing ? db.select({ id: t.orders.id, title: t.orders.type, sub: t.users.email, krw: t.orders.amountKrw, status: t.orders.status }).from(t.orders).innerJoin(t.users, eq(t.users.id, t.orders.userId)).where(or(ilike(t.orders.id, `${like.slice(1)}`), ilike(t.users.email, like), ilike(t.orders.depositorName, like))).orderBy(desc(t.orders.createdAt)).limit(6) : [],
    support ? db.select({ id: t.supportTickets.id, title: t.supportTickets.subject, status: t.supportTickets.status }).from(t.supportTickets).where(ilike(t.supportTickets.subject, like)).orderBy(desc(t.supportTickets.createdAt)).limit(6) : [],
  ]);
  return { users: us, servers: ss, orders: os, tickets: ts };
});
