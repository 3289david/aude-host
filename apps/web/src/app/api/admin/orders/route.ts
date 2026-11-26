import { db, t, eq, desc, ilike, or, and, type SQL } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async (req) => {
  await requireAdminArea("billing");
  const status = req.nextUrl.searchParams.get("status");
  const q = req.nextUrl.searchParams.get("q");
  const conds: SQL[] = [];
  if (status) conds.push(eq(t.orders.status, status as "PENDING"));
  if (q) conds.push(or(ilike(t.users.email, `%${q}%`), ilike(t.orders.depositorName, `%${q}%`), eq(t.orders.id, q))!);
  return db.select({ o: t.orders, email: t.users.email }).from(t.orders).innerJoin(t.users, eq(t.users.id, t.orders.userId)).where(conds.length ? and(...conds) : undefined).orderBy(desc(t.orders.createdAt)).limit(300);
});
