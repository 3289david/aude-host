import { z } from "zod";
import { resizePoolServer } from "@aude/core/pools";
import { route, requireVerifiedUser, body, bad } from "@/lib/http";

/** 사양 안에서 서버 크기 다시 나누기 */
export const PATCH = route<{ id: string; sid: string }>(async (req, { sid }) => {
  const u = await requireVerifiedUser();
  const b = await body(req, z.object({ memoryMb: z.number().int(), diskMb: z.number().int(), cpuPercent: z.number().int() }));
  try { await resizePoolServer(u.id, sid, b); } catch (e) { throw bad(e instanceof Error ? e.message : "변경하지 못했습니다."); }
  return { ok: true };
});
