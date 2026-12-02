import { tunnelJoinLog } from "@aude/core/tunnels";
import { route, requireUser } from "@/lib/http";

/** 프로: 최근 접속 기록 */
export const GET = route<{ tid: string }>(async (_req, { tid }) => {
  const u = await requireUser();
  return tunnelJoinLog(u.id, tid);
});
