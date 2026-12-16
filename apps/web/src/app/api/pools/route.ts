import { db, t, eq, and, ne, desc, inArray, or } from "@aude/db";
import { poolUsage, poolCategory, poolDiskUsedMb, quotePool, storageState, STORAGE_MAX_MB } from "@aude/core/pools";
import { route, requireUser } from "@/lib/http";
import { workspaces } from "@/lib/ws";

/** 내 사양 + 공유받은 사양 */
export const GET = route(async (req) => {
  const u = await requireUser(), now = req.nextUrl.searchParams.get("ws") ? (await workspaces(u.id)).now : null;
  const memberOf = await db.select({ poolId: t.poolMembers.poolId }).from(t.poolMembers).where(eq(t.poolMembers.userId, u.id));
  const ids = memberOf.map((m) => m.poolId);
  const pools = await db.select().from(t.resourcePools)
    .where(ids.length ? or(eq(t.resourcePools.ownerId, u.id), inArray(t.resourcePools.id, ids)) : eq(t.resourcePools.ownerId, u.id))
    .orderBy(desc(t.resourcePools.createdAt));
  const pending = await storageState(pools.map((p) => p.id));
  const all = await Promise.all(pools.map(async (p) => {
    const isOwner = p.ownerId === u.id;
    // 서로 상관없는 조회는 한꺼번에
    const [servers, members, owner, diskUsedMb, used] = await Promise.all([
      db.query.servers.findMany({ where: and(eq(t.servers.poolId, p.id), ne(t.servers.status, "DELETED")), with: { plan: true, egg: true, owner: true } }),
      db.select({ id: t.users.id, name: t.users.name, email: t.users.email }).from(t.poolMembers).innerJoin(t.users, eq(t.users.id, t.poolMembers.userId)).where(eq(t.poolMembers.poolId, p.id)),
      isOwner ? Promise.resolve(null) : db.query.users.findFirst({ where: eq(t.users.id, p.ownerId) }),
      poolDiskUsedMb(p.id).catch(() => 0),
      poolUsage(p.id),
    ]);
    // 종류: 안의 서버, 없으면 살 때 고른 종류 (이름 · 가격을 그 종류의 표에서)
    const category = servers[0]?.category ?? await poolCategory(p.id);
    return {
      category,
      // 실제로 쓰는 저장공간 (80% 넘으면 늘리기 버튼)
      diskUsedMb,
      id: p.id, memoryMb: p.memoryMb, diskMb: p.diskMb, cpuPercent: p.cpuPercent, expiresAt: p.expiresAt, autoRenew: p.autoRenew, renewKrw: quotePool(p, { renewal: true, category }), storagePending: pending.has(p.id), storageMaxed: p.diskMb >= STORAGE_MAX_MB,
      isOwner, ownerName: isOwner ? u.name : owner?.name ?? "",
      // 공유받은 사람에게는 다른 사람의 이메일을 보여주지 않는다
      members: members.map((m) => ({ id: m.id, name: m.name, email: isOwner ? m.email : null, me: m.id === u.id })),
      used,
      servers: servers.map((s) => ({
        id: s.id, name: s.name, status: s.status, category: s.category, workspaceId: s.workspaceId, egg: s.egg?.name ?? null,
        memoryMb: s.plan.memoryMb, diskMb: s.plan.diskMb, cpuPercent: s.plan.cpuPercent,
        ownerName: s.owner.name, mine: s.ownerId === u.id, canResize: s.ownerId === u.id || isOwner,
      })),
    };
  }));
  // 아직 설치하지 않은 것은 개인용에 둔다
  return all.filter((p) => !now || (now.personal ? !p.servers.length || p.servers.some((s) => !s.workspaceId) : p.servers.some((s) => s.workspaceId === now.id)));
});
