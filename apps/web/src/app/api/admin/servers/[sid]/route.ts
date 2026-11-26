import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { ops } from "@aude/core/serverOps";
import { suspendServer, extendServer, deleteServer, migrateServer, transferOwnership } from "@aude/core/provisioning";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, notFound, bad } from "@/lib/http";

export const maxDuration = 300;

const S = z.discriminatedUnion("action", [
  z.object({ action: z.literal("power"), signal: z.enum(["start", "stop", "restart", "kill"]) }),
  z.object({ action: z.literal("suspend"), reason: z.string().max(200) }),
  z.object({ action: z.literal("unsuspend") }),
  z.object({ action: z.literal("delete") }),
  z.object({ action: z.literal("extend"), days: z.number().int().min(1).max(365), reason: z.string().max(200) }),
  z.object({ action: z.literal("migrate"), nodeId: z.string() }),
  z.object({ action: z.literal("setOwner"), email: z.string().email() }),
  z.object({ action: z.literal("addMember"), email: z.string().email(), role: z.enum(["ADMIN", "MODERATOR", "DEVELOPER", "VIEWER"]) }),
]);

export const POST = route<{ sid: string }>(async (req, { sid }) => {
  const u = await requireAdminArea("servers");
  const s = await db.query.servers.findFirst({ where: eq(t.servers.id, sid) });
  if (!s) throw notFound();
  const b = await body(req, S);
  const logs: string[] = [];
  switch (b.action) {
    case "power": await ops.power(s, b.signal); break;
    case "suspend": await suspendServer(sid, "SUSPENDED", b.reason); break;
    case "unsuspend": await ops.unsuspend(s); await db.update(t.servers).set({ status: "ACTIVE" }).where(eq(t.servers.id, sid)); break;
    case "delete": await deleteServer(sid, u.id); break;
    case "extend": await extendServer(sid, b.days, u.id, `admin: ${b.reason}`); break;
    case "migrate": await migrateServer(sid, b.nodeId, u.id, (m) => logs.push(m)); break;
    case "setOwner": {
      const to = await db.query.users.findFirst({ where: eq(t.users.email, b.email.toLowerCase()) });
      if (!to) throw bad("사용자를 찾을 수 없습니다.");
      await transferOwnership(sid, to.id, u.id);
      break;
    }
    case "addMember": {
      const to = await db.query.users.findFirst({ where: eq(t.users.email, b.email.toLowerCase()) });
      if (!to) throw bad("사용자를 찾을 수 없습니다.");
      await db.insert(t.serverMembers).values({ serverId: sid, userId: to.id, role: b.role }).onConflictDoUpdate({ target: [t.serverMembers.serverId, t.serverMembers.userId], set: { role: b.role } });
      break;
    }
  }
  await logActivity({ serverId: sid, userId: u.id, action: `admin.server.${b.action}`, meta: b });
  return { ok: true, logs };
});
