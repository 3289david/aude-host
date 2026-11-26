import { db, t, eq, desc } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async () => {
  await requireAdminArea("billing");
  return db.select({ p: t.preorders, email: t.users.email, plan: t.plans.name, orderStatus: t.orders.status }).from(t.preorders)
    .innerJoin(t.users, eq(t.users.id, t.preorders.userId)).innerJoin(t.plans, eq(t.plans.id, t.preorders.planId)).innerJoin(t.orders, eq(t.orders.id, t.preorders.orderId))
    .orderBy(desc(t.preorders.createdAt)).limit(200);
});
