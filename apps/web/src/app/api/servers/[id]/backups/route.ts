import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { AUTO_PREFIX } from "@aude/core/autoBackup";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "backups");
  return ops.backups.list(a.server);
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "backups");
  const b = await body(req, z.object({ name: z.string().max(100).optional() }));
  // "자동 " 으로 시작하는 이름은 자동 백업으로 여겨 지워질 수 있어서 바꾼다
  const name = b.name?.trim().startsWith(AUTO_PREFIX.trim()) ? `직접 ${b.name.trim()}` : b.name;
  await ops.backups.create(a.server, name);
  await logActivity({ serverId: id, userId: a.user.id, action: "backup.create", meta: { name } });
  return { ok: true };
});
