import { z } from "zod";
import { autoBackupInfo, setAutoBackup } from "@aude/core/autoBackup";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

/** 자동 백업 설정 */
export const GET = route<{ id: string }>(async (_req, { id }) => { const a = await requireServer(id, "backups"); return autoBackupInfo(a.server); });

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "backups");
  const b = await body(req, z.object({ on: z.boolean().optional(), hour: z.number().int().min(0).max(23).nullable().optional(), keep: z.number().int().min(1).max(100).optional() }));
  await setAutoBackup(a.server, b);
  await logActivity({ serverId: id, userId: a.user.id, action: "backup.auto", meta: b });
  return { ok: true };
});
