import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { pteroClient } from "@aude/core/pterodactyl";
import { route, requireServer, body, notFound, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "startup");
  return db.select({ id: t.envGroups.id, name: t.envGroups.name }).from(t.envGroupLinks).innerJoin(t.envGroups, eq(t.envGroups.id, t.envGroupLinks.envGroupId)).where(eq(t.envGroupLinks.serverId, id));
});

/** 그룹 연결/해제. 연결 시 그룹 변수를 서버 시작 변수에 적용 (해당 변수가 템플릿에 있을 때) */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "startup");
  const b = await body(req, z.object({ groupId: z.string(), linked: z.boolean() }));
  const g = await db.query.envGroups.findFirst({ where: and(eq(t.envGroups.id, b.groupId), eq(t.envGroups.ownerId, a.user.id)) });
  if (!g) throw notFound("환경변수 그룹을 찾을 수 없습니다.");
  if (!b.linked) {
    await db.delete(t.envGroupLinks).where(and(eq(t.envGroupLinks.envGroupId, g.id), eq(t.envGroupLinks.serverId, id)));
    return { ok: true };
  }
  await db.insert(t.envGroupLinks).values({ envGroupId: g.id, serverId: id }).onConflictDoNothing();
  if (a.server.backend !== "PTERODACTYL") throw bad("VPS 는 /etc/environment 를 직접 사용하세요.");
  const st = await pteroClient.startup(a.server.pteroIdentifier!);
  const editable = new Set(st.variables.filter((v) => v.is_editable).map((v) => v.env_variable));
  const applied: string[] = [], skipped: string[] = [];
  for (const [k, v] of Object.entries(g.vars)) {
    if (editable.has(k)) { await pteroClient.setVariable(a.server.pteroIdentifier!, k, v); applied.push(k); } else skipped.push(k);
  }
  return { ok: true, applied, skipped };
});
