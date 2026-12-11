// 포인트로 자동 연장: 자동 연장을 켠 유료 서버(사양)는 만료 하루 전부터 포인트로 30일 연장한다.
// 할인(크리스마스 특가 · 내 쿠폰)은 손으로 결제할 때와 똑같이 가장 큰 것 하나가 붙는다.
// 포인트가 모자라면 만료 전까지 하루에 한 번 메일로 알린다.
import { db, t, eq, and, lt, gt, sql } from "@aude/db";
import { createOrder, previewOrder } from "./billing";
import { notices, once } from "./notices";
import { systemLog } from "./activity";

const DAY = 86_400_000;

async function poolName(poolId: string) {
  const [s] = await db.select({ name: t.servers.name }).from(t.servers).where(and(eq(t.servers.poolId, poolId), sql`${t.servers.status} <> 'DELETED'`)).limit(1);
  return s?.name ?? "유료 서버";
}

export async function runAutoRenew(now = new Date()) {
  // 하루 안에 끝나는 것과, 이미 끝났지만 아직 지워지지 않은 것(7일 안)
  const due = await db.select().from(t.resourcePools).where(and(
    eq(t.resourcePools.autoRenew, true),
    lt(t.resourcePools.expiresAt, new Date(now.getTime() + DAY)),
    gt(t.resourcePools.expiresAt, new Date(now.getTime() - 7 * DAY)),
  ));
  for (const pool of due) {
    let key: string | null = null;
    try {
      const owner = await db.query.users.findFirst({ where: eq(t.users.id, pool.ownerId) });
      if (!owner || owner.banned || owner.deletedAt) continue;
      const name = await poolName(pool.id);
      const pv = await previewOrder(owner.id, "POOL_RENEWAL", { poolId: pool.id });
      if (owner.points < pv.total) {
        // 하루에 한 번만 알린다
        if (await once(`autorenew-low:${pool.id}:${now.toISOString().slice(0, 10)}`)) {
          await notices.autoRenewFailed(owner, { name, need: pv.total, have: owner.points, expiresAt: pool.expiresAt });
        }
        continue;
      }
      // 같은 만료일로 두 번 연장하지 않게
      key = `autorenew:${pool.id}:${pool.expiresAt.toISOString()}`;
      if (!(await once(key))) { key = null; continue; }
      await createOrder({ userId: owner.id, type: "POOL_RENEWAL", method: "POINTS", payload: { poolId: pool.id } });
      const after = await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, pool.id) });
      await notices.autoRenewed(owner, { name, points: pv.total, until: after?.expiresAt ?? pool.expiresAt, label: pv.label || undefined });
    } catch (e) {
      // 연장하지 못했으면 다음 번에 다시 해 볼 수 있게
      if (key) await db.delete(t.discordRewardKeys).where(eq(t.discordRewardKeys.key, key)).catch(() => undefined);
      await systemLog("error", "autorenew", e instanceof Error ? e.message : String(e), { poolId: pool.id }).catch(() => undefined);
    }
  }
}

/** 자동 연장 켜기 · 끄기 (사양 소유자만) */
export async function setAutoRenew(userId: string, poolId: string, on: boolean) {
  const pool = await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, poolId) });
  if (!pool || pool.ownerId !== userId) throw new Error("내 서버만 바꿀 수 있어요.");
  await db.update(t.resourcePools).set({ autoRenew: on }).where(eq(t.resourcePools.id, poolId));
  return { autoRenew: on };
}
