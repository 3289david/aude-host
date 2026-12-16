// 저장 요금: 한 시간마다 용량을 재서 쌓고, 하루에 한 번 포인트로 낸다.
import { db, t, eq, sql } from "@aude/db";
import { notices, userById } from "../notices";
import { S3Error } from "./sig";
import { GB, MONTH_HOURS, STORAGE_PRICE } from "./price";

const DAY = 86_400_000;
const late = (a: { unpaidSince: Date | null } | undefined) => !!a?.unpaidSince && Date.now() - a.unpaidSince.getTime() > STORAGE_PRICE.graceDays * DAY;

/** 무료 용량을 넘긴 사람마다 지난번부터 흐른 시간만큼 요금을 쌓는다 */
export async function accrueStorage(now = new Date()) {
  const rows = await db.execute<{ user_id: string; bytes: string }>(sql`
    select b.user_id, sum(x.size)::text as bytes from storage_buckets b join (
      select bucket_id, size from storage_objects union all select u.bucket_id, p.size from storage_parts p join storage_uploads u on u.id = p.upload_id
    ) x on x.bucket_id = b.id group by b.user_id having sum(x.size) > ${STORAGE_PRICE.freeGb * GB}`);
  const over = new Map([...rows].map((r) => [r.user_id, Number(r.bytes)]));
  for (const a of await db.select().from(t.storageAccounts)) {
    // 워커가 멈춰 있던 동안은 얼마나 썼는지 모르니 두 시간까지만 받는다
    const hours = Math.min(2, Math.max(0, (now.getTime() - a.measuredAt.getTime()) / 3600_000)), extra = Math.max(0, (over.get(a.userId) ?? 0) / GB - STORAGE_PRICE.freeGb);
    over.delete(a.userId);
    await db.update(t.storageAccounts).set({ owed: sql`${t.storageAccounts.owed} + ${(extra * STORAGE_PRICE.perGb * hours) / MONTH_HOURS}::float8`, measuredAt: now }).where(eq(t.storageAccounts.userId, a.userId));
  }
  // 처음 넘긴 사람은 지금부터 잰다
  for (const userId of over.keys()) await db.insert(t.storageAccounts).values({ userId, measuredAt: now, paidAt: now }).onConflictDoNothing();
}

/** 쌓인 요금을 포인트로 낸다. 모자라면 있는 만큼만 내고 나머지는 밀린 요금으로 둔다 */
export async function settleStorage(userId: string, now = new Date()) {
  const r = await db.transaction(async (tx) => {
    const [a] = await tx.select().from(t.storageAccounts).where(eq(t.storageAccounts.userId, userId)).for("update"); if (!a) return null;
    const [u] = await tx.select({ points: t.users.points }).from(t.users).where(eq(t.users.id, userId)).for("update"); if (!u) return null;
    const due = Math.floor(a.owed + 1e-6), pay = Math.min(due, Math.max(0, u.points)), short = due - pay;
    if (pay) { await tx.update(t.users).set({ points: sql`${t.users.points} - ${pay}` }).where(eq(t.users.id, userId)); await tx.insert(t.pointLogs).values({ userId, delta: -pay, reason: "STORAGE", refId: null }); }
    const unpaidSince = short > 0 ? a.unpaidSince ?? now : null;
    const [next] = await tx.update(t.storageAccounts).set({ owed: sql`greatest(0, ${t.storageAccounts.owed} - ${pay}::float8)`, unpaidSince, paidAt: now }).where(eq(t.storageAccounts.userId, userId)).returning();
    return { account: next!, short, first: short > 0 && !a.unpaidSince };
  });
  if (r?.first) { const u = await userById(userId); if (u) await notices.storageUnpaid(u, { amount: r.short, days: STORAGE_PRICE.graceDays }).catch((e) => console.error("[storage]", e)); }
  return r?.account;
}

/** 워커가 한 시간마다: 재고, 하루가 지났거나 밀린 사람은 낸다 */
export async function billStorage(now = new Date()) {
  await accrueStorage(now);
  for (const a of await db.select().from(t.storageAccounts)) if (a.owed >= 1 && (a.unpaidSince || now.getTime() - a.paidAt.getTime() >= DAY - 60_000)) await settleStorage(a.userId, now);
}

/** 새 파일을 받아도 되는지. 막기 전에 한 번 더 내 본다 (방금 충전했을 수 있다) */
export async function canStore(userId: string) {
  let a = await db.query.storageAccounts.findFirst({ where: eq(t.storageAccounts.userId, userId) }); if (!late(a)) return;
  a = await settleStorage(userId); if (late(a)) throw new S3Error("PaymentRequired", "저장 요금이 밀려 있어요. 포인트를 충전하면 바로 올릴 수 있어요.", 402);
}
export async function storageBill(userId: string) {
  const a = await db.query.storageAccounts.findFirst({ where: eq(t.storageAccounts.userId, userId) });
  return { owed: Math.floor(a?.owed ?? 0), unpaid: !!a?.unpaidSince, blocked: late(a) };
}
