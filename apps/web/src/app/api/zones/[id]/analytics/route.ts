import { zoneAnalytics } from "@aude/core/zones";
import { route, requireUser, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  try { return await zoneAnalytics(id, u); } catch (e) { throw bad(e instanceof Error ? e.message : "통계를 가져오지 못했어요."); }
});
