import { searchDomains, domainPrices } from "@aude/core/registrar";
import { route, requireUser, bad, rateLimit } from "@/lib/http";

/** 살 수 있는 도메인 찾기 */
export const GET = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`zone-search:${u.id}`, 30, 600);
  const q = req.nextUrl.searchParams.get("q") ?? "";
  try { return { results: await searchDomains(q), prices: domainPrices() }; } catch (e) { throw bad(e instanceof Error ? e.message : "찾지 못했어요."); }
});
