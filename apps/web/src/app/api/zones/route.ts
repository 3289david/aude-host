import { z } from "zod";
import { listZones, addZone } from "@aude/core/zones";
import { route, requireUser, requireVerifiedUser, body, bad, rateLimit } from "@/lib/http";

/** 내 도메인 (워크스페이스 도메인 포함) */
export const GET = route(async () => {
  const u = await requireUser();
  return listZones(u);
});

/** 이미 가진 도메인 넣기 */
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  await rateLimit(`zone-add:${u.id}`, 20, 3600);
  const b = await body(req, z.object({ name: z.string().max(253), workspaceId: z.string().nullable().optional() }));
  try { return await addZone(u, b.name, b.workspaceId ?? null); } catch (e) { throw bad(e instanceof Error ? e.message : "넣지 못했어요."); }
});
