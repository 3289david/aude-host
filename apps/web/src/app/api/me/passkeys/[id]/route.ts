import { db, t, eq, and } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireUser, notFound } from "@/lib/http";

/** 패스키 지우기 */
export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  const [row] = await db.delete(t.passkeys).where(and(eq(t.passkeys.id, id), eq(t.passkeys.userId, u.id))).returning();
  if (!row) throw notFound();
  await logActivity({ userId: u.id, action: "passkey.removed", meta: { name: row.name } });
  return { ok: true };
});
