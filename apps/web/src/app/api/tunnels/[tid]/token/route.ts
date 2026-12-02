import { resetTunnelToken } from "@aude/core/tunnels";
import { route, requireUser } from "@/lib/http";

/** 새 키 (예전 키는 더 못 씀) */
export const POST = route<{ tid: string }>(async (_req, { tid }) => {
  const u = await requireUser();
  return { token: await resetTunnelToken(u.id, tid) };
});
