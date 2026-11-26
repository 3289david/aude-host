import { db, t, eq, desc } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async (req) => {
  await requireAdminArea("support");
  const status = req.nextUrl.searchParams.get("status") as "OPEN" | "ANSWERED" | "CLOSED" | null;
  return db.select({ id: t.supportTickets.id, subject: t.supportTickets.subject, status: t.supportTickets.status, updatedAt: t.supportTickets.updatedAt, user: t.users.email })
    .from(t.supportTickets).innerJoin(t.users, eq(t.users.id, t.supportTickets.userId)).where(status ? eq(t.supportTickets.status, status) : undefined).orderBy(desc(t.supportTickets.updatedAt)).limit(200);
});
