// 서버 설치가 끝났는지 확인하고, 실패했으면 손님이 누르지 않아도 알아서 다시 설치한다
import { db, t, eq, and, gt, sql } from "@aude/db";
import { ptero } from "./pterodactyl";
import { ops, type ServerRow } from "./serverOps";
import { logActivity, systemLog } from "./activity";
import { notify } from "./discord";

export type InstallState = "ready" | "installing" | "failed" | "unknown";
const RETRY = "server.install_retry", GAVE_UP = "server.install_failed", MAX = 2;

/** 패널이 알려 주는 진짜 설치 상태 */
export async function installState(s: ServerRow): Promise<InstallState> {
  if (s.status === "INSTALL_FAILED") return "failed";
  if (s.backend !== "PTERODACTYL") return "ready";
  if (!s.pteroServerId) return "installing";
  const p = await ptero.getServer(s.pteroServerId).catch(() => null);
  if (!p) return "unknown";
  if (p.status === "installing") return "installing";
  return p.status === "install_failed" || p.status === "reinstall_failed" ? "failed" : "ready";
}

const count = async (serverId: string, action: string) =>
  (await db.select({ n: sql<number>`count(*)::int` }).from(t.activityLogs).where(and(eq(t.activityLogs.serverId, serverId), eq(t.activityLogs.action, action), gt(t.activityLogs.createdAt, new Date(Date.now() - 86_400_000)))))[0]?.n ?? 0;

/** 설치 상태를 보고, 실패했으면 하루에 두 번까지 다시 설치한다. 그래도 안 되면 관리자에게 알린다 */
export async function healInstall(s: ServerRow): Promise<InstallState> {
  const st = await installState(s);
  if (st !== "failed" || !s.pteroServerId) return st;
  // 설치 화면과 워커가 같이 불러도 한 번만
  return db.transaction(async (tx) => {
    const [lock] = (await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${`install:${s.id}`})) as ok`)) as unknown as { ok: boolean }[];
    if (lock && !lock.ok) return "installing" as const;
    if ((await count(s.id, RETRY)) < MAX) {
      await logActivity({ serverId: s.id, action: RETRY });
      await ops.reinstall(s);
      return "installing" as const;
    }
    if (!(await count(s.id, GAVE_UP))) {
      await logActivity({ serverId: s.id, action: GAVE_UP });
      await systemLog("error", "install", `서버 설치가 계속 실패해요 (${s.name})`, { serverId: s.id });
      await notify("error", "서버 설치 실패", `${s.name} 서버가 ${MAX}번 다시 설치해도 실패했어요. 패널의 설치 기록을 확인해 주세요.`);
    }
    return "failed" as const;
  });
}
