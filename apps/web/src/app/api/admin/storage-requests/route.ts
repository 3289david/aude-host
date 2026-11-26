import { db, t, eq, desc } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

/** 검토 대기 중인 저장공간 추가 신청 */
export const GET = route(async () => {
  await requireAdminArea("servers");
  return db.select({ id: t.storageRequests.id, usagePct: t.storageRequests.usagePct, createdAt: t.storageRequests.createdAt, email: t.users.email, poolId: t.resourcePools.id, diskMb: t.resourcePools.diskMb, memoryMb: t.resourcePools.memoryMb })
    .from(t.storageRequests)
    .innerJoin(t.users, eq(t.users.id, t.storageRequests.userId))
    .innerJoin(t.resourcePools, eq(t.resourcePools.id, t.storageRequests.poolId))
    .where(eq(t.storageRequests.status, "PENDING")).orderBy(desc(t.storageRequests.createdAt)).limit(200);
});
