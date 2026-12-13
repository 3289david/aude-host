import { db, t, eq, and } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireUser, notFound } from "@/lib/http";

/** 인증서 지우기 (그 인증서로는 더 로그인할 수 없다) */
export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  const [row] = await db.delete(t.userCerts).where(and(eq(t.userCerts.id, id), eq(t.userCerts.userId, u.id))).returning();
  if (!row) throw notFound();
  await logActivity({ userId: u.id, action: "cert.revoked", meta: { name: row.name } });
  return { ok: true };
});
