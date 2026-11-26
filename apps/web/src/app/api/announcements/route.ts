import { db, t, eq, and, lte, or, isNull, gt } from "@aude/db";
import { route } from "@/lib/http";

export const GET = route(async () => {
  const now = new Date();
  return db.select({ id: t.announcements.id, message: t.announcements.message, level: t.announcements.level }).from(t.announcements)
    .where(and(eq(t.announcements.active, true), lte(t.announcements.startsAt, now), or(isNull(t.announcements.endsAt), gt(t.announcements.endsAt, now))));
});
