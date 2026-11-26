import { db, t, sql, eq, and, gte, count, sum, inArray } from "@aude/db";
import { route, requireAdmin } from "@/lib/http";

export const GET = route(async () => {
  await requireAdmin();
  const d30 = new Date(Date.now() - 30 * 86400_000);
  const d1 = new Date(Date.now() - 86400_000);
  const [users] = await db.select({ n: count() }).from(t.users);
  const [newUsers] = await db.select({ n: count() }).from(t.users).where(gte(t.users.createdAt, d30));
  const byStatus = await db.select({ status: t.servers.status, n: count() }).from(t.servers).groupBy(t.servers.status);
  const byCat = await db.select({ category: t.servers.category, n: count() }).from(t.servers).where(eq(t.servers.status, "ACTIVE")).groupBy(t.servers.category);
  const [rev30] = await db.select({ s: sum(t.orders.amountKrw) }).from(t.orders).where(and(inArray(t.orders.status, ["PAID", "FULFILLED"]), gte(t.orders.paidAt, d30)));
  const [rev1] = await db.select({ s: sum(t.orders.amountKrw) }).from(t.orders).where(and(inArray(t.orders.status, ["PAID", "FULFILLED"]), gte(t.orders.paidAt, d1)));
  const daily = await db.execute(sql`select to_char(date_trunc('day', paid_at at time zone 'Asia/Seoul'), 'YYYY-MM-DD') as day, coalesce(sum(amount_krw),0)::int as krw, count(*)::int as orders from orders where status in ('PAID','FULFILLED') and paid_at >= ${d30.toISOString()}::timestamptz group by 1 order by 1`);
  const [pendingOrders] = await db.select({ n: count() }).from(t.orders).where(eq(t.orders.status, "PENDING"));
  const [openTickets] = await db.select({ n: count() }).from(t.supportTickets).where(inArray(t.supportTickets.status, ["OPEN"]));
  const [cryptoReview] = await db.select({ n: count() }).from(t.cryptoPayments).where(eq(t.cryptoPayments.status, "REVIEW"));
  const [preorders] = await db.select({ n: count() }).from(t.preorders).where(eq(t.preorders.status, "WAITING"));
  const [grants] = await db.select({ n: count() }).from(t.pendingGrants).where(eq(t.pendingGrants.status, "PENDING"));
  return {
    users: users?.n ?? 0, newUsers30d: newUsers?.n ?? 0, serversByStatus: byStatus, activeByCategory: byCat,
    revenue30d: Number(rev30?.s ?? 0), revenue24h: Number(rev1?.s ?? 0), daily: daily as unknown as { day: string; krw: number; orders: number }[],
    queues: { pendingOrders: pendingOrders?.n ?? 0, openTickets: openTickets?.n ?? 0, cryptoReview: cryptoReview?.n ?? 0, preorders: preorders?.n ?? 0, grants: grants?.n ?? 0 },
  };
});
