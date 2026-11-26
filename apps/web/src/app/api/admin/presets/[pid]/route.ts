import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { route, requireAdminArea, body } from "@/lib/http";

export const POST = route<{ pid: string }>(async (req, { pid }) => {
  await requireAdminArea("content");
  const b = await body(req, z.object({ action: z.enum(["approve", "unpublish", "delete", "resolveReports"]) }));
  if (b.action === "approve") await db.update(t.communityPresets).set({ approved: true }).where(eq(t.communityPresets.id, pid));
  if (b.action === "unpublish") await db.update(t.communityPresets).set({ approved: false }).where(eq(t.communityPresets.id, pid));
  if (b.action === "delete") await db.delete(t.communityPresets).where(eq(t.communityPresets.id, pid));
  if (b.action === "resolveReports" || b.action === "delete" || b.action === "unpublish") await db.update(t.presetReports).set({ resolved: true }).where(eq(t.presetReports.presetId, pid)).catch(() => undefined);
  return { ok: true };
});
