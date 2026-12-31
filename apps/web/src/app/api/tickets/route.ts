import { z } from "zod";
import { db, t, eq, desc } from "@aude/db";
import { notify } from "@aude/core/discord";
import { getServerAccess } from "@aude/core/permissions";
import { route, requireUser, body, rateLimit } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  return db.select().from(t.supportTickets).where(eq(t.supportTickets.userId, u.id)).orderBy(desc(t.supportTickets.updatedAt));
});

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`ticket:${u.id}`, 5, 3600);
  const b = await body(req, z.object({ subject: z.string().min(2).max(120), body: z.string().min(2).max(5000), serverId: z.string().optional() }));
  // 내가 볼 수 있는 서버만 붙인다
  const sv = b.serverId ? await getServerAccess(b.serverId, u) : null;
  const [tk] = await db.insert(t.supportTickets).values({ userId: u.id, subject: b.subject, serverId: sv?.server.id ?? null }).returning();
  await db.insert(t.supportMessages).values({ ticketId: tk!.id, authorId: u.id, body: b.body });
  await notify("admin", "새 지원 티켓", `${u.email}: ${b.subject}`);
  return { id: tk!.id };
});
