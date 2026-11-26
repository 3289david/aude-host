import { db, t, eq, desc } from "@aude/db";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "ai");
  return db.select().from(t.aiActions).where(eq(t.aiActions.serverId, id)).orderBy(desc(t.aiActions.createdAt)).limit(100);
});
