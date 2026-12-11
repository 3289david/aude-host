import { db, t, eq, desc } from "@aude/db";
import { route, requireUser } from "@/lib/http";

/** 내 패스키 목록 */
export const GET = route(async () => {
  const u = await requireUser();
  return db.select({ id: t.passkeys.id, name: t.passkeys.name, createdAt: t.passkeys.createdAt, lastUsedAt: t.passkeys.lastUsedAt })
    .from(t.passkeys).where(eq(t.passkeys.userId, u.id)).orderBy(desc(t.passkeys.createdAt));
});
