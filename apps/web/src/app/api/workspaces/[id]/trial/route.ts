import { startTrial } from "@aude/core/workspaces";
import { route, requireUser, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 기업 기능 14일 무료 체험 시작 */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  try { return await startTrial(id, u, await clientIp()); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
