import { ops } from "@aude/core/serverOps";
import { route, requireServer } from "@/lib/http";

/** 브라우저가 직접 붙을 웹소켓 정보 (Pterodactyl Wings 토큰 / LXC 서명 URL) */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "console.read");
  const conn = await ops.consoleConnection(a.server);
  return { ...conn, canWrite: a.role !== "VIEWER" };
});
