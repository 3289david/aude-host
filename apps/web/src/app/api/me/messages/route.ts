import { db, t, eq, and, desc, isNull } from "@aude/db";
import { route, requireUser } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  return db.select().from(t.userMessages).where(eq(t.userMessages.userId, u.id)).orderBy(desc(t.userMessages.createdAt)).limit(50);
});

export const POST = route(async () => {
  const u = await requireUser();
  await db.update(t.userMessages).set({ readAt: new Date() }).where(and(eq(t.userMessages.userId, u.id), isNull(t.userMessages.readAt)));
  return { ok: true };
});
