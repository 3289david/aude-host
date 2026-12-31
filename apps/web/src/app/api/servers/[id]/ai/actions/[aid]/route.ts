import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { decideAiAction } from "@aude/core/ai";
import { can } from "@aude/core/permissions";
import { route, requireServer, body, notFound, forbidden } from "@/lib/http";

export const POST = route<{ id: string; aid: string }>(async (req, { id, aid }) => {
  const a = await requireServer(id, "ai");
  const act = await db.query.aiActions.findFirst({ where: and(eq(t.aiActions.id, aid), eq(t.aiActions.serverId, id)) });
  if (!act) throw notFound();
  if (!(a.role === "OWNER" || a.role === "ADMIN" || can(a.role, "danger"))) throw forbidden("승인은 소유자/관리자만 할 수 있어요.");
  const { approve } = await body(req, z.object({ approve: z.boolean() }));
  return decideAiAction(aid, { id: a.user.id, role: a.role }, approve);
});
