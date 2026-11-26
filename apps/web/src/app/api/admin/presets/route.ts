import { db, t, eq, desc } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async () => {
  await requireAdminArea("content");
  const pending = await db.select({ p: t.communityPresets, author: t.users.email }).from(t.communityPresets).innerJoin(t.users, eq(t.users.id, t.communityPresets.authorId)).where(eq(t.communityPresets.approved, false)).orderBy(desc(t.communityPresets.createdAt));
  const reports = await db.select({ r: t.presetReports, title: t.communityPresets.title }).from(t.presetReports).innerJoin(t.communityPresets, eq(t.communityPresets.id, t.presetReports.presetId)).where(eq(t.presetReports.resolved, false)).orderBy(desc(t.presetReports.createdAt));
  return { pending, reports };
});
