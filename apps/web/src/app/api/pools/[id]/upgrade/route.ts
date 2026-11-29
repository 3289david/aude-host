import { quotePoolUpgrade, POOL_LIMITS } from "@aude/core/pools";
import { route, requireUser, bad } from "@/lib/http";

/** 사양 늘리기 미리 보기: ?memoryMb=&cpuPercent= → 추가금 · 남은 날 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const q = req.nextUrl.searchParams;
  try {
    const r = await quotePoolUpgrade(u.id, id, { memoryMb: Number(q.get("memoryMb")), cpuPercent: Number(q.get("cpuPercent")) });
    return { ...r, limits: POOL_LIMITS.pool };
  } catch (e) {
    throw bad(e instanceof Error ? e.message : String(e));
  }
});
