import { workspaceServerIds, workspaceTarget } from "@aude/core/workspaces";
import { workspaces, wsForNew } from "@/lib/ws";
import { z } from "zod";
import { db, t, eq, and, ne, inArray, desc } from "@aude/db";
import { createFreeServer } from "@aude/core/freeServer";
import { route, requireVerifiedUser, requireUser, body } from "@/lib/http";

/** ?ws=1 이면 지금 워크스페이스의 것만. 개인용에는 나에게 따로 공유된 서버도 보인다 */
export const GET = route(async (req) => {
  const u = await requireUser(), now = req.nextUrl.searchParams.get("ws") ? (await workspaces(u.id)).now : null;
  const memberOf = await db.select({ id: t.serverMembers.serverId }).from(t.serverMembers).where(eq(t.serverMembers.userId, u.id));
  // 내가 멤버인 서버 + 내 워크스페이스의 서버
  const ids = [...new Set([...memberOf.map((m) => m.id), ...(await workspaceServerIds(u.id))])];
  if (ids.length === 0) return [];
  const rows = await db.query.servers.findMany({
    where: and(inArray(t.servers.id, ids), ne(t.servers.status, "DELETED")),
    with: { plan: true, egg: true, node: true },
    orderBy: desc(t.servers.createdAt),
  });
  // 목록에서 바로 복사할 주소: 연결된 첫 주소(도메인)
  const doms = rows.length ? await db.select({ serverId: t.domains.serverId, hostname: t.domains.hostname }).from(t.domains).where(inArray(t.domains.serverId, rows.map((r) => r.id))) : [];
  const addr = new Map<string, string>();
  for (const d of doms) if (!addr.has(d.serverId)) addr.set(d.serverId, d.hostname);
  return rows.filter((s) => !now || (now.personal ? !s.workspaceId : s.workspaceId === now.id)).map((s) => ({
    address: addr.get(s.id) ?? null,
    id: s.id, name: s.name, status: s.status, category: s.category, backend: s.backend, expiresAt: s.expiresAt, poolId: s.poolId, workspaceId: s.workspaceId,
    plan: { name: s.plan.name, isFree: s.plan.isFree, memoryMb: s.plan.memoryMb, diskMb: s.plan.diskMb, cpuPercent: s.plan.cpuPercent },
    egg: s.egg ? { name: s.egg.name, variant: s.egg.variant } : null,
    node: s.node ? { name: s.node.name, location: s.node.location } : null,
    owner: s.ownerId === u.id,
  }));
});

/** 무료 서버 생성 (유료는 /api/orders) */
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const b = await body(req, z.object({ planId: z.string(), name: z.string().min(1).max(60), eggId: z.string().optional(), presetId: z.string().optional() }));
  const s = await createFreeServer(u, b, await workspaceTarget(await wsForNew(u.id), u));
  return { id: s.id };
});
