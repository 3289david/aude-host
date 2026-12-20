import { searchAudit } from "@aude/core/enterprise";
import { requireEnterprise } from "@aude/core/workspaces";
import { route, requireUser, bad } from "@/lib/http";

// 엑셀이 수식으로 읽지 않게 = + - @ 로 시작하는 칸은 앞에 ' 를 붙인다
const cell = (v: unknown) => { const s = v == null ? "" : typeof v === "object" ? (v instanceof Date ? v.toISOString() : JSON.stringify(v)) : String(v); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };

/** 감사 기록 내보내기 (기업). 검색과 같은 조건, ?format=csv|jsonl */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const q = req.nextUrl.searchParams, get = (k: string) => q.get(k) || undefined;
  try {
    await requireEnterprise(id);
    const { rows } = await searchAudit(id, u, { from: get("from"), to: get("to"), actor: get("actor"), kind: get("kind"), q: get("q"), limit: 10_000 });
    const day = new Date().toISOString().slice(0, 10);
    if (q.get("format") === "jsonl") {
      // 보안 시스템(SIEM)에 바로 넣기 좋은 한 줄 한 이벤트
      const body = rows.map((r) => JSON.stringify({ id: r.id, at: r.createdAt, action: r.action, actor: r.actorId ? { id: r.actorId, name: r.actor, email: r.actorEmail } : null, target: r.target, ip: r.ip, meta: r.meta, workspaceId: id })).join("\n");
      return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "content-disposition": `attachment; filename="audest-audit-${day}.jsonl"`, "cache-control": "no-store" } });
    }
    const csv = ["시각,사람,이메일,한 일,대상,IP,자세히", ...rows.map((r) => [r.createdAt, r.actor, r.actorEmail, r.action, r.target, r.ip, r.meta].map(cell).join(","))].join("\r\n");
    return new Response(`\uFEFF${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audest-audit-${day}.csv"`, "cache-control": "no-store" } });
  } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
