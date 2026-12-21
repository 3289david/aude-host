import { z } from "zod";
import { listFreeSites, createFreeSite, deleteFreeSite, freeSiteBase, FREE_SITES_PER_USER } from "@aude/core/freeSites";
import { route, requireVerifiedUser, requireUser, body, bad, rateLimit } from "@/lib/http";

/** 무료 웹사이트 목록 · 주소 끝 */
export const GET = route(async () => {
  const u = await requireUser();
  return { base: freeSiteBase(), max: FREE_SITES_PER_USER, sites: await listFreeSites(u.id) };
});
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  await rateLimit(`web-site:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ name: z.string().max(40), spa: z.boolean().optional() }));
  try { return await createFreeSite(u.id, b); } catch (e) { throw bad(e instanceof Error ? e.message : "만들지 못했어요."); }
});
export const DELETE = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ id: z.string() }));
  try { await deleteFreeSite(u.id, b.id); } catch (e) { throw bad(e instanceof Error ? e.message : "지우지 못했어요."); }
  return { ok: true };
});
