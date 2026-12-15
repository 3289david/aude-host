import { auditLog, requireEnterprise } from "@aude/core/workspaces";
import { route, requireUser, bad } from "@/lib/http";

// 엑셀이 수식으로 읽지 않게 = + - @ 로 시작하는 칸은 앞에 ' 를 붙인다
const cell = (v: unknown) => { const s = v == null ? "" : typeof v === "object" ? (v instanceof Date ? v.toISOString() : JSON.stringify(v)) : String(v); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
/** 감사 기록 내려받기 (기업) */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  try {
    const rows = await auditLog(id, u, 10_000);
    await requireEnterprise(id);
    const csv = ["시각,사람,한 일,대상,IP,자세히", ...rows.map((r) => [r.createdAt, r.actor, r.action, r.target, r.ip, r.meta].map(cell).join(","))].join("\r\n");
    return new Response(`﻿${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audest-audit-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
  } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
