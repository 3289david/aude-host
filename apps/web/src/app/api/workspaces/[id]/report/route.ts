import { accessReport } from "@aude/core/enterprise";
import { route, requireUser, bad } from "@/lib/http";

const cell = (v: unknown) => { const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
const ROLE: Record<string, string> = { OWNER: "소유자", ADMIN: "관리자", MEMBER: "멤버", BILLING: "결제 담당", VIEWER: "보기만" };

/** 접근 권한 보고서 (기업). ?format=csv 면 파일로 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  try {
    const rows = await accessReport(id, u);
    if (req.nextUrl.searchParams.get("format") !== "csv") return { members: rows };
    const csv = ["이름,이메일,역할,2단계 인증,패스키,인증서,마지막 로그인,로그인 방법,들어온 날,회사 도메인,SCIM", ...rows.map((r) => [r.name, r.email, ROLE[r.role] ?? r.role, r.totp ? "켜짐" : "꺼짐", r.passkeys, r.certs, r.lastLogin, r.lastMethod, r.joinedAt, r.companyDomain ? "예" : "아니요", r.scim ? "예" : "아니요"].map(cell).join(","))].join("\r\n");
    return new Response(`\uFEFF${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audest-access-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
  } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
