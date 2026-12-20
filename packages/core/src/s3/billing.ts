// 저장 요금: 한 시간마다 용량을 재서 쌓고, 하루에 한 번 포인트로 낸다.
// 장부는 워크스페이스마다 따로 있다 (scope = 워크스페이스 ID, 개인용은 사용자 ID).
// 포인트는 사람에게 있어서 어느 워크스페이스든 같은 포인트로 낸다: 개인용은 본인, 함께 쓰는 워크스페이스는 주인.
// 무료 용량은 사람마다 한 번만, 개인 워크스페이스에 준다.
import { db, t, eq, sql } from "@aude/db";
import { notices, userById } from "../notices";
import { S3Error } from "./sig";
import { GB, MONTH_HOURS, STORAGE_PRICE } from "./price";

const DAY = 86_400_000;
const late = (a: { unpaidSince: Date | null } | undefined) => !!a?.unpaidSince && Date.now() - a.unpaidSince.getTime() > STORAGE_PRICE.graceDays * DAY;

/** 이 장부의 요금을 내는 사람 */
export async function payerOf(scope: string) {
  const w = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, scope), columns: { ownerId: true } }); return w?.ownerId ?? scope;
}
/** 돈을 내야 하는 용량 (GB). 개인용만 무료 용량을 뺀다 */
const billable = (bytes: number, personal: boolean) => Math.max(0, bytes / GB - (personal ? STORAGE_PRICE.freeGb : 0));

/** 장부마다 지난번부터 흐른 시간만큼 요금을 쌓는다 */
export async function accrueStorage(now = new Date()) {
  const rows = await db.execute<{ scope: string; personal: boolean; bytes: string }>(sql`
    select coalesce(b.workspace_id, b.user_id) as scope, bool_and(b.workspace_id is null) as personal, sum(x.size)::text as bytes from storage_buckets b join (
      select bucket_id, size from storage_objects union all select u.bucket_id, p.size from storage_parts p join storage_uploads u on u.id = p.upload_id
    ) x on x.bucket_id = b.id group by 1`);
  const over = new Map([...rows].map((r) => [r.scope, billable(Number(r.bytes), r.personal)] as const).filter(([, gb]) => gb > 0));
  for (const a of await db.select().from(t.storageAccounts)) {
    // 워커가 멈춰 있던 동안은 얼마나 썼는지 모르니 두 시간까지만 받는다
    const hours = Math.min(2, Math.max(0, (now.getTime() - a.measuredAt.getTime()) / 3600_000)), extra = over.get(a.scope) ?? 0;
    over.delete(a.scope);
    await db.update(t.storageAccounts).set({ owed: sql`${t.storageAccounts.owed} + ${(extra * STORAGE_PRICE.perGb * hours) / MONTH_HOURS}::float8`, measuredAt: now }).where(eq(t.storageAccounts.scope, a.scope));
  }
  // 처음 넘긴 곳은 지금부터 잰다
  for (const scope of over.keys()) await db.insert(t.storageAccounts).values({ scope, measuredAt: now, paidAt: now }).onConflictDoNothing();
}

/** 쌓인 요금을 포인트로 낸다. 모자라면 있는 만큼만 내고 나머지는 밀린 요금으로 둔다 */
export async function settleStorage(scope: string, now = new Date()) {
  const userId = await payerOf(scope);
  const r = await db.transaction(async (tx) => {
    const [a] = await tx.select().from(t.storageAccounts).where(eq(t.storageAccounts.scope, scope)).for("update"); if (!a) return null;
    const [u] = await tx.select({ points: t.users.points }).from(t.users).where(eq(t.users.id, userId)).for("update"); if (!u) return null;
    const due = Math.floor(a.owed + 1e-6), pay = Math.min(due, Math.max(0, u.points)), short = due - pay;
    if (pay) { await tx.update(t.users).set({ points: sql`${t.users.points} - ${pay}` }).where(eq(t.users.id, userId)); await tx.insert(t.pointLogs).values({ userId, delta: -pay, reason: "STORAGE", refId: scope === userId ? null : scope }); }
    const unpaidSince = short > 0 ? a.unpaidSince ?? now : null;
    const [next] = await tx.update(t.storageAccounts).set({ owed: sql`greatest(0, ${t.storageAccounts.owed} - ${pay}::float8)`, unpaidSince, paidAt: now }).where(eq(t.storageAccounts.scope, scope)).returning();
    return { account: next!, short, first: short > 0 && !a.unpaidSince };
  });
  if (r?.first) { const u = await userById(userId); if (u) await notices.storageUnpaid(u, { amount: r.short, days: STORAGE_PRICE.graceDays }).catch((e) => console.error("[storage]", e)); }
  return r?.account;
}

/** 워커가 한 시간마다: 재고, 하루가 지났거나 밀린 사람은 낸다 */
export async function billStorage(now = new Date()) {
  await accrueStorage(now);
  for (const a of await db.select().from(t.storageAccounts)) if (a.owed >= 1 && (a.unpaidSince || now.getTime() - a.paidAt.getTime() >= DAY - 60_000)) await settleStorage(a.scope, now);
}

/** 새 파일을 받아도 되는지. 막기 전에 한 번 더 내 본다 (방금 충전했을 수 있다) */
export async function canStore(scope: string) {
  let a = await db.query.storageAccounts.findFirst({ where: eq(t.storageAccounts.scope, scope) }); if (!late(a)) return;
  a = await settleStorage(scope); if (late(a)) throw new S3Error("PaymentRequired", "저장 요금이 밀려 있어요. 포인트를 충전하면 바로 올릴 수 있어요.", 402);
}
export async function storageBill(scope: string) {
  const a = await db.query.storageAccounts.findFirst({ where: eq(t.storageAccounts.scope, scope) }), payer = await payerOf(scope);
  return { owed: Math.floor(a?.owed ?? 0), unpaid: !!a?.unpaidSince, blocked: late(a), personal: payer === scope };
}
