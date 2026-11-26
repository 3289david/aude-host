import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

/** 일시정지: 프로세스를 끄고 유지보수 모드로 시작을 막는다. 해제 시 다시 시작 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "power");
  const { paused } = await body(req, z.object({ paused: z.boolean() }));
  if (paused) {
    await ops.power(a.server, "stop").catch(() => ops.power(a.server, "kill"));
    await db.update(t.servers).set({ maintenance: true, maintenanceMsg: "일시정지됨" }).where(eq(t.servers.id, id));
  } else {
    await db.update(t.servers).set({ maintenance: false, maintenanceMsg: null }).where(eq(t.servers.id, id));
    await ops.power(a.server, "start");
  }
  await logActivity({ serverId: id, userId: a.user.id, action: paused ? "server.paused" : "server.resumed" });
  return { ok: true };
});
