import { db, t, eq, desc } from "@aude/db";
import { AI_TOOL_LABELS } from "@aude/core/ai";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "ai");
  const list = await db.select().from(t.aiActions).where(eq(t.aiActions.serverId, id)).orderBy(desc(t.aiActions.createdAt)).limit(100);
  return list.map((x) => ({ ...x, label: AI_TOOL_LABELS[x.tool] ?? x.tool }));
});
