import { db, t, eq, and, isNull } from "@aude/db";
import { route, requireUser } from "@/lib/http";

export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  await db.delete(t.apiTokens).where(and(eq(t.apiTokens.id, id), eq(t.apiTokens.userId, u.id), isNull(t.apiTokens.workspaceId)));
  return { ok: true };
});
