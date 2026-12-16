import { z } from "zod";
import { startClaim } from "@aude/core/domainVerify";
import { listZones } from "@aude/core/zones";
import { workspaces, wsForNew } from "@/lib/ws";
import { route, requireUser, requireVerifiedUser, body, bad, rateLimit } from "@/lib/http";

/** 내 도메인. ?ws=1 이면 지금 워크스페이스의 것만 */
export const GET = route(async (req) => {
  const u = await requireUser();
  const z = await listZones(u); if (!req.nextUrl.searchParams.get("ws")) return z;
  const { now } = await workspaces(u.id); return z.filter((x) => (now.personal ? !x.workspaceId : x.workspaceId === now.id));
});

/** 가진 도메인 연결: 바로 만들지 않고 소유 확인부터 시작한다 */
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  await rateLimit(`zone-add:${u.id}`, 20, 3600);
  const b = await body(req, z.object({ name: z.string().max(253), workspaceId: z.string().nullable().optional() }));
  try { const c = await startClaim(u, b.name, b.workspaceId ?? await wsForNew(u.id)); return { claimId: c.id }; } catch (e) { throw bad(e instanceof Error ? e.message : "넣지 못했어요."); }
});
