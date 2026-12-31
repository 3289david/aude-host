import { ops } from "@aude/core/serverOps";
import { can } from "@aude/core/permissions";
import { route, requireServer, rateLimit } from "@/lib/http";

/** 브라우저가 직접 붙을 웹소켓 정보 (Pterodactyl Wings 토큰 / LXC 서명 URL) */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "console.read");
  // 보기만 되는 사람에게는 로그 글만 준다. 콘솔 연결 정보에는 명령 · 전원 권한이 함께 들어 있다
  if (!can(a.role, "console.write")) {
    await rateLimit(`console-read:${a.user.id}`, 120, 300);
    const [lines, r] = await Promise.all([ops.recentLogs(a.server), ops.resources(a.server).catch(() => null)]);
    return { kind: "read", lines: lines.slice(-300), state: r?.state ?? null, stats: r && { state: r.state, cpu: r.cpuPercent, memoryMb: r.memoryMb, diskMb: r.diskMb, netRx: r.netRxBytes, netTx: r.netTxBytes, uptimeMs: r.uptimeMs }, canWrite: false };
  }
  const conn = await ops.consoleConnection(a.server);
  return { ...conn, canWrite: true };
});
