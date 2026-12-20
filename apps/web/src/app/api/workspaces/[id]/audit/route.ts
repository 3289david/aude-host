import { searchAudit } from "@aude/core/enterprise";
import { route, requireUser, bad } from "@/lib/http";

/** 감사 기록 검색 (관리자 이상). ?from&to&actor&kind&q&before */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const q = req.nextUrl.searchParams, get = (k: string) => q.get(k) || undefined;
  try { return await searchAudit(id, u, { from: get("from"), to: get("to"), actor: get("actor"), kind: get("kind"), q: get("q"), before: get("before"), limit: 100 }); }
  catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
