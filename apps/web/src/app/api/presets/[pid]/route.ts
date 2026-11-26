import { z } from "zod";
import { db, t } from "@aude/db";
import { route, requireUser, body } from "@/lib/http";

/** 신고 */
export const POST = route<{ pid: string }>(async (req, { pid }) => {
  const u = await requireUser();
  const { reason } = await body(req, z.object({ reason: z.string().min(2).max(500) }));
  await db.insert(t.presetReports).values({ presetId: pid, userId: u.id, reason });
  return { ok: true };
});
