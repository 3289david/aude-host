import { unreadSiteMail } from "@aude/core/adminMail";
import { db, t, sql, eq, and, gte, lt, count, sum, inArray, desc } from "@aude/db";
import { hasAdminArea } from "@aude/core/permissions";
import { route, requireAdmin } from "@/lib/http";
import { pendingReviewCount } from "@aude/core/reviews";

export const GET = route(async () => {
  const me = await requireAdmin();
  // 맡은 영역의 숫자만 보낸다
  const [billing, people] = await Promise.all([hasAdminArea(me, "billing"), hasAdminArea(me, "users")]);
  const d30 = new Date(Date.now() - 30 * 86400_000);
  const d1 = new Date(Date.now() - 86400_000);
  const [users] = await db.select({ n: count() }).from(t.users);
  const [newUsers] = await db.select({ n: count() }).from(t.users).where(gte(t.users.createdAt, d30));
  const byStatus = await db.select({ status: t.servers.status, n: count() }).from(t.servers).groupBy(t.servers.status);
  const byCat = await db.select({ category: t.servers.category, n: count() }).from(t.servers).where(eq(t.servers.status, "ACTIVE")).groupBy(t.servers.category);
  const [rev30] = await db.select({ s: sum(t.orders.amountKrw) }).from(t.orders).where(and(inArray(t.orders.status, ["PAID", "FULFILLED"]), gte(t.orders.paidAt, d30)));
  const [rev1] = await db.select({ s: sum(t.orders.amountKrw) }).from(t.orders).where(and(inArray(t.orders.status, ["PAID", "FULFILLED"]), gte(t.orders.paidAt, d1)));
  const daily = await db.execute(sql`select to_char(date_trunc('day', paid_at at time zone 'Asia/Seoul'), 'YYYY-MM-DD') as day, coalesce(sum(amount_krw),0)::int as krw, count(*)::int as orders from orders where status in ('PAID','FULFILLED') and paid_at >= ${d30.toISOString()}::timestamptz group by 1 order by 1`);
  const d60 = new Date(Date.now() - 60 * 86400_000);
  const [revPrev] = await db.select({ s: sum(t.orders.amountKrw) }).from(t.orders).where(and(inArray(t.orders.status, ["PAID", "FULFILLED"]), gte(t.orders.paidAt, d60), lt(t.orders.paidAt, d30)));
  const signups = await db.execute(sql`select to_char(date_trunc('day', created_at at time zone 'Asia/Seoul'), 'YYYY-MM-DD') as day, count(*)::int as n from users where created_at >= ${d30.toISOString()}::timestamptz group by 1 order by 1`);
  const recentOrders = await db.select({ id: t.orders.id, type: t.orders.type, status: t.orders.status, amountKrw: t.orders.amountKrw, createdAt: t.orders.createdAt, email: t.users.email })
    .from(t.orders).innerJoin(t.users, eq(t.users.id, t.orders.userId)).orderBy(desc(t.orders.createdAt)).limit(6);
  const recentUsers = await db.select({ id: t.users.id, email: t.users.email, name: t.users.name, createdAt: t.users.createdAt }).from(t.users).orderBy(desc(t.users.createdAt)).limit(6);
  const [pendingOrders] = await db.select({ n: count() }).from(t.orders).where(eq(t.orders.status, "PENDING"));
  const [openTickets] = await db.select({ n: count() }).from(t.supportTickets).where(inArray(t.supportTickets.status, ["OPEN"]));
  const [cryptoReview] = await db.select({ n: count() }).from(t.cryptoPayments).where(eq(t.cryptoPayments.status, "REVIEW"));
  const [preorders] = await db.select({ n: count() }).from(t.preorders).where(eq(t.preorders.status, "WAITING"));
  const [grants] = await db.select({ n: count() }).from(t.pendingGrants).where(eq(t.pendingGrants.status, "PENDING"));
  const [taxDocs] = await db.select({ n: count() }).from(t.taxDocs).where(eq(t.taxDocs.status, "REQUESTED"));
  const [storage] = await db.select({ n: count() }).from(t.storageRequests).where(eq(t.storageRequests.status, "PENDING"));
  return {
    can: { billing, users: people },
    users: users?.n ?? 0, newUsers30d: newUsers?.n ?? 0, serversByStatus: byStatus, activeByCategory: byCat,
    revenue30d: billing ? Number(rev30?.s ?? 0) : 0, revenuePrev30d: billing ? Number(revPrev?.s ?? 0) : 0, signups: signups as unknown as { day: string; n: number }[], recentOrders: billing ? recentOrders : [], recentUsers: people ? recentUsers : [], revenue24h: billing ? Number(rev1?.s ?? 0) : 0, daily: (billing ? daily : []) as unknown as { day: string; krw: number; orders: number }[],
    queues: { pendingOrders: pendingOrders?.n ?? 0, openTickets: openTickets?.n ?? 0, cryptoReview: cryptoReview?.n ?? 0, preorders: preorders?.n ?? 0, grants: grants?.n ?? 0, taxDocs: taxDocs?.n ?? 0, storage: storage?.n ?? 0, reviews: await pendingReviewCount(), mails: await unreadSiteMail() },
  };
});
