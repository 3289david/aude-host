import { auditLog } from "@aude/core/workspaces";
import { route, requireUser, bad } from "@/lib/http";

/** 감사 기록 (관리자 이상) */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  try { return await auditLog(id, u); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
