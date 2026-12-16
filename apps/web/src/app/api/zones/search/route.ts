import { searchDomains, SEARCH_SETS, type SearchSet } from "@aude/core/registrar";
import { route, requireUser, bad, rateLimit } from "@/lib/http";

/** 살 수 있는 도메인 찾기 */
export const GET = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`zone-search:${u.id}`, 160, 600);
  const q = req.nextUrl.searchParams.get("q") ?? "", set = (req.nextUrl.searchParams.get("set") ?? "main") as SearchSet; if (!Object.hasOwn(SEARCH_SETS, set)) throw bad("찾지 못했어요.");
  try { return { results: (await searchDomains(q, set)).map(({ domain, status, priceKrw }) => ({ domain, status, priceKrw })) }; } catch (e) { throw bad(e instanceof Error ? e.message : "찾지 못했어요."); }
});
