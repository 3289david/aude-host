import { db, t, eq, desc, inArray } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async () => {
  await requireAdminArea("billing");
  return db.select({ p: t.cryptoPayments, email: t.users.email, amountKrw: t.orders.amountKrw }).from(t.cryptoPayments)
    .innerJoin(t.orders, eq(t.orders.id, t.cryptoPayments.orderId)).innerJoin(t.users, eq(t.users.id, t.orders.userId))
    .where(inArray(t.cryptoPayments.status, ["REVIEW", "DETECTED", "AWAITING"])).orderBy(desc(t.cryptoPayments.createdAt)).limit(200);
});
