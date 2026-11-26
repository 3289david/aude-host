import { requestStorage } from "@aude/core/pools";
import { route, requireVerifiedUser, bad, rateLimit } from "@/lib/http";

/** 저장공간 +20GB 신청 (사용량 80% 이상이면 바로 늘어남) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireVerifiedUser();
  await rateLimit(`storage:${u.id}`, 10, 3600);
  try { return await requestStorage(u.id, id); } catch (e) { throw bad(e instanceof Error ? e.message : "신청하지 못했어요."); }
});
