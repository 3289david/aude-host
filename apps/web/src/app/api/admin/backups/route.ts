import { backupStatus, queueBackup } from "@aude/core/offsite";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, bad } from "@/lib/http";

/** Storage Box 백업 상태와 기록 */
export const GET = route(async () => { await requireAdminArea("nodes"); return backupStatus(); });

/** 지금 백업 (워커가 1분 안에 시작) */
export const POST = route(async () => {
  const admin = await requireAdminArea("nodes");
  try { const r = await queueBackup(admin.id); await logActivity({ userId: admin.id, action: "admin.backup.run", meta: { id: r.id } }); return r; }
  catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
