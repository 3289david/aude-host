import { z } from "zod";
import { db, t, eq, desc } from "@aude/db";
import { notify } from "@aude/core/discord";
import { route, requireUser, body, rateLimit } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  return db.select().from(t.supportTickets).where(eq(t.supportTickets.userId, u.id)).orderBy(desc(t.supportTickets.updatedAt));
});

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`ticket:${u.id}`, 5, 3600);
  const b = await body(req, z.object({ subject: z.string().min(2).max(120), body: z.string().min(2).max(5000), serverId: z.string().optional() }));
  const [tk] = await db.insert(t.supportTickets).values({ userId: u.id, subject: b.subject, serverId: b.serverId ?? null }).returning();
  await db.insert(t.supportMessages).values({ ticketId: tk!.id, authorId: u.id, body: b.body });
  await notify("admin", "새 지원 티켓", `${u.email}: ${b.subject}`);
  return { id: tk!.id };
});
