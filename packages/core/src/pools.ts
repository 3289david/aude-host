// 사양(리소스 풀): RAM/디스크/CPU 를 묶음으로 구매하고 서버별로 나눠 쓴다.
import { db, t, eq, and, ne, sql, desc, inArray, gt } from "@aude/db";
import { provisionServer, extendServer, applyLimits } from "./provisioning";
import { ops } from "./serverOps";
import { notify } from "./discord";
import { logActivity, systemLog } from "./activity";
import { randomToken } from "./security";

const DAY = 86_400_000;
import { tierFor, perGbOf, groupOf, GROUPS } from "./tiers";
export { tiersFor, tierFor, tierName, groupOf, GROUPS } from "./tiers";

export const POOL_PERIOD_DAYS = 30;
/** 사양 서버마다 쓸 수 있는 포트 수 (만들 때 1개, 나머지는 서버의 네트워크 탭에서 필요할 때 추가) */
export const POOL_PORTS = Number(process.env.POOL_PORTS ?? 100);

/** 최소/단위 (UI 와 서버 검증 공통) */
export const POOL_LIMITS = {
  pool: { memoryMb: { min: 4096, max: 32768, step: 4096 }, diskMb: { min: 20480, max: 20480, step: 1024 }, cpuPercent: { min: 50, max: 3200, step: 25 } },
  server: { memoryMb: 256, diskMb: 1024, cpuPercent: 10 },
};

/**
 * 30일 기준 단가(원). 환경변수로 조정.
 * 기본: RAM 1GB 당 1,500원 (4GB = 6,000원). CPU 와 저장공간은 무료 (저장공간은 신청으로 100GB 까지 무료 추가. DB 는 요금제에 적힌 만큼만).
 */
export function poolPrices() {
  return {
    ramPerGbKrw: Number(process.env.POOL_PRICE_RAM_GB_KRW ?? 1500),
    diskPerGbKrw: Number(process.env.POOL_PRICE_DISK_GB_KRW ?? 100),
    diskIncludedGb: Number(process.env.POOL_DISK_INCLUDED_GB ?? 20),
    cpuPer100Krw: Number(process.env.POOL_PRICE_CPU_100_KRW ?? 0),
  };
}

export type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };

export function validatePoolSpec(s: Spec, category?: string | null) {
  // 요금제 표에 있는 크기만 판다. CPU 도 그 요금제만큼만 (가격은 RAM 으로 정해지니, 더 크게 적어 보내면 공짜로 받게 된다)
  const tier = tierFor(category, s.memoryMb);
  if (!tier || s.diskMb !== tier.diskMb || !Number.isInteger(s.cpuPercent) || s.cpuPercent <= 0 || s.cpuPercent > tier.cpuPercent) throw new Error("고를 수 없는 크기예요. 화면을 새로고침하고 다시 골라 주세요.");
}

export function quotePool(s: Spec, opts: { renewal?: boolean; category?: string | null } = {}): number {
  if (!opts.renewal) validatePoolSpec(s, opts.category); // 갱신은 늘어난 저장공간 그대로 (무료)
  return monthlyKrw(s.memoryMb, s.cpuPercent, opts.category);
}

/** 30일 가격: 서버 종류의 요금제 표에 있는 크기면 표의 가격, 아니면 예전 계산 (RAM 1GB 당) */
export function monthlyKrw(memoryMb: number, cpuPercent: number, category?: string | null) {
  const tier = tierFor(category, memoryMb);
  if (tier) return tier.priceKrw;
  const p = poolPrices();
  const raw = (memoryMb / 1024) * p.ramPerGbKrw + (cpuPercent / 100) * p.cpuPer100Krw; // 저장공간은 무료
  return Math.max(10, Math.ceil(raw / 10) * 10);
}

/** CPU 는 RAM 과 같게: RAM 1GB 당 1 vCPU (100%). 이보다 작으면 올려 준다 */
export const cpuForRam = (memoryMb: number) => Math.floor(memoryMb / 1024) * 100;

/** 유료 서버의 종류: 안의 서버 기준. 아직 서버가 없으면 구매할 때 고른 종류(주문의 템플릿)로 */
export async function poolCategory(poolId: string) {
  const s = await db.query.servers.findFirst({ where: and(eq(t.servers.poolId, poolId), ne(t.servers.status, "DELETED")), columns: { category: true } });
  if (s) return s.category;
  const [o] = await db.select({ payload: t.orders.payload }).from(t.orders)
    .where(and(eq(t.orders.type, "POOL"), sql`${t.orders.payload}->>'poolId' = ${poolId}`)).limit(1);
  const eggId = o?.payload.eggId;
  if (!eggId) return null;
  const egg = await db.query.eggs.findFirst({ where: eq(t.eggs.id, eggId), columns: { category: true } });
  return egg?.category ?? null;
}

/** 이 사양을 살 때 고른 서버 종류. 주문 없이 받은 사양(관리자 지급 등)이나 예전 주문은 undefined (제한 없음) */
async function purchasedCategory(poolId: string): Promise<string | null | undefined> {
  const [o] = await db.select({ payload: t.orders.payload }).from(t.orders)
    .where(and(eq(t.orders.type, "POOL"), sql`${t.orders.payload}->>'poolId' = ${poolId}`)).limit(1);
  if (!o) return undefined;
  const eggId = o.payload.eggId;
  if (!eggId) return undefined; // 예전 주문: 종류를 나누기 전에 산 사양이라 막지 않는다
  const egg = await db.query.eggs.findFirst({ where: eq(t.eggs.id, eggId), columns: { category: true } });
  return egg?.category ?? null;
}

export async function createPool(userId: string, input: Spec, category?: string | null) {
  // 크기는 주문할 때 확인했다. CPU 는 보낸 값이 아니라 늘 요금제 값
  const s = { ...input, cpuPercent: tierFor(category, input.memoryMb)?.cpuPercent ?? cpuForRam(input.memoryMb) };
  const [pool] = await db.insert(t.resourcePools).values({ ownerId: userId, ...s, expiresAt: new Date(Date.now() + POOL_PERIOD_DAYS * DAY) }).returning();
  if (!pool) throw new Error("사양 생성 실패");
  await logActivity({ userId, action: "pool.created", meta: { poolId: pool.id, ...s } });
  return pool;
}

/** 풀 안 서버들이 쓰는 합계 (삭제된 서버 제외). exceptServerId 는 크기 변경 시 자기 자신 제외용 */
export async function poolUsage(poolId: string, exceptServerId?: string): Promise<Spec> {
  const rows = await db
    .select({ mem: sql<number>`coalesce(sum(${t.plans.memoryMb}),0)`, disk: sql<number>`coalesce(sum(${t.plans.diskMb}),0)`, cpu: sql<number>`coalesce(sum(${t.plans.cpuPercent}),0)` })
    .from(t.servers).innerJoin(t.plans, eq(t.plans.id, t.servers.planId))
    .where(and(eq(t.servers.poolId, poolId), ne(t.servers.status, "DELETED"), exceptServerId ? ne(t.servers.id, exceptServerId) : undefined));
  return { memoryMb: Number(rows[0]?.mem ?? 0), diskMb: Number(rows[0]?.disk ?? 0), cpuPercent: Number(rows[0]?.cpu ?? 0) };
}

/** 한 사양을 함께 쓰는 최대 인원 (소유자 포함) */
export const POOL_MAX_PEOPLE = Number(process.env.POOL_MAX_PEOPLE ?? 10);

/** 사양을 쓸 수 있는지 (소유자 또는 공유받은 사람) */
export async function poolAccess(userId: string, poolId: string) {
  const pool = await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, poolId) });
  if (!pool) throw new Error("사양을 찾을 수 없어요.");
  if (pool.ownerId === userId) return { pool, isOwner: true };
  const m = await db.query.poolMembers.findFirst({ where: and(eq(t.poolMembers.poolId, poolId), eq(t.poolMembers.userId, userId)) });
  if (!m) throw new Error("사양을 찾을 수 없어요.");
  return { pool, isOwner: false };
}

/** 사양 공유: 가입한 사용자의 이메일로 추가 (소유자만) */
export async function addPoolMember(ownerId: string, poolId: string, email: string) {
  const { pool, isOwner } = await poolAccess(ownerId, poolId);
  if (!isOwner) throw new Error("사양 소유자만 공유할 수 있어요.");
  const target = await db.query.users.findFirst({ where: eq(t.users.email, email.trim().toLowerCase()) });
  if (!target) throw new Error("이 이메일로 가입한 사용자가 없어요. 먼저 Audest에 가입해 달라고 해 주세요.");
  if (target.id === ownerId) throw new Error("본인은 추가할 수 없어요.");
  const members = await db.select({ id: t.poolMembers.id }).from(t.poolMembers).where(eq(t.poolMembers.poolId, poolId));
  if (members.length + 1 >= POOL_MAX_PEOPLE) throw new Error(`한 사양은 나를 포함해 최대 ${POOL_MAX_PEOPLE}명까지 함께 쓸 수 있어요.`);
  const [row] = await db.insert(t.poolMembers).values({ poolId, userId: target.id }).onConflictDoNothing().returning();
  if (!row) throw new Error("이미 공유된 사용자예요.");
  const owner = await db.query.users.findFirst({ where: eq(t.users.id, ownerId) });
  await db.insert(t.userMessages).values({ userId: target.id, title: "서버를 공유받았어요", body: `${owner?.name ?? "누군가"} 님이 RAM ${Math.round(pool.memoryMb / 1024)}GB 사양을 함께 쓰도록 초대했어요. '내 서버'에서 서버를 만들 수 있어요.` });
  await logActivity({ userId: ownerId, action: "pool.member_added", meta: { poolId, member: target.id } });
  return { id: target.id, name: target.name, email: target.email };
}

/** 공유 해제: 소유자는 누구든, 공유받은 사람은 자기 자신만 (나가기). 그 사람이 만든 서버는 그대로 남는다 */
export async function removePoolMember(actorId: string, poolId: string, userId: string) {
  const { isOwner } = await poolAccess(actorId, poolId);
  if (!isOwner && actorId !== userId) throw new Error("권한이 없어요.");
  await db.delete(t.poolMembers).where(and(eq(t.poolMembers.poolId, poolId), eq(t.poolMembers.userId, userId)));
  await logActivity({ userId: actorId, action: "pool.member_removed", meta: { poolId, member: userId } });
}

function checkFits(pool: Spec, used: Spec, want: Spec) {
  const m = POOL_LIMITS.server;
  if (want.memoryMb < m.memoryMb || want.diskMb < m.diskMb || want.cpuPercent < m.cpuPercent) throw new Error(`서버 하나에 최소 RAM ${m.memoryMb}MB, 디스크 ${m.diskMb}MB, CPU ${m.cpuPercent}% 가 필요해요.`);
  if (used.memoryMb + want.memoryMb > pool.memoryMb) throw new Error(`RAM 이 부족해요. (남은 ${pool.memoryMb - used.memoryMb}MB)`);
  if (used.diskMb + want.diskMb > pool.diskMb) throw new Error(`디스크가 부족해요. (남은 ${pool.diskMb - used.diskMb}MB)`);
  if (used.cpuPercent + want.cpuPercent > pool.cpuPercent) throw new Error(`CPU 가 부족해요. (남은 ${pool.cpuPercent - used.cpuPercent}%)`);
}

/** 풀 안에서 서버 생성. 서버마다 숨은 플랜(가격 0)을 만들어 기존 생성/제한 로직을 그대로 쓴다. */
export async function createPoolServer(input: { userId: string; poolId: string; name: string; category: typeof t.servers.$inferSelect["category"]; eggId?: string; presetId?: string; workspaceId?: string | null } & Spec) {
  const { pool } = await poolAccess(input.userId, input.poolId);
  if (pool.expiresAt < new Date()) throw new Error("만료된 사양이에요. 먼저 갱신하세요.");
  const want: Spec = { memoryMb: input.memoryMb, diskMb: input.diskMb, cpuPercent: input.cpuPercent };
  checkFits(pool, await poolUsage(pool.id), want);
  const egg = input.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, input.eggId) }) : null;
  if (!egg || !egg.enabled || egg.category !== input.category) throw new Error("선택할 수 없는 템플릿이에요.");
  // 마크 가격으로 산 사양에 더 비싼 봇 · 웹 · DB 서버를 만들지 못하게 (산 종류보다 1GB 당 가격이 높으면 안 됨)
  const bought = await purchasedCategory(pool.id);
  if (bought !== undefined && perGbOf(input.category) > perGbOf(bought)) {
    const name = (c?: string | null) => GROUPS.find((g) => g.id === groupOf(c))?.name ?? "다른 종류";
    throw new Error(`이 사양은 ${name(bought)} 가격으로 산 거라 ${name(input.category)} 서버는 만들 수 없어요. ${name(input.category)} 요금제로 따로 사 주세요.`);
  }

  const backend = input.category === "GENERAL" ? "LXC" : "PTERODACTYL";
  const [plan] = await db.insert(t.plans).values({
    slug: `pool-${randomToken(8)}`, name: `사양 서버 (${input.memoryMb}MB)`, category: input.category, backend,
    ...want, databases: -1 /* 무제한 */, backups: 10, allocations: POOL_PORTS,
    priceKrw: 0, isFree: false, active: false, eggId: egg.id,
  }).returning();
  if (!plan) throw new Error("서버 구성 생성 실패");
  const server = await provisionServer({ userId: input.userId, planId: plan.id, name: input.name, eggId: egg.id, presetId: input.presetId, workspaceId: input.workspaceId });
  await db.update(t.servers).set({ poolId: pool.id, expiresAt: pool.expiresAt }).where(eq(t.servers.id, server.id));
  // 공유받은 사람이 만든 서버는 사양 소유자도 관리할 수 있게 관리자로 넣는다
  if (pool.ownerId !== input.userId) await db.insert(t.serverMembers).values({ serverId: server.id, userId: pool.ownerId, role: "ADMIN" }).onConflictDoNothing();
  return { ...server, poolId: pool.id };
}

/** 풀 안에서 서버 크기 재배분 */
export async function resizePoolServer(userId: string, serverId: string, want: Spec) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!server || !server.poolId) throw new Error("사양 서버를 찾을 수 없어요.");
  if (server.status === "DELETED") throw new Error("삭제된 서버예요.");
  const { pool, isOwner } = await poolAccess(userId, server.poolId);
  // 서버를 만든 사람이나 사양 소유자만 크기를 바꿀 수 있다
  if (server.ownerId !== userId && !isOwner) throw new Error("이 서버의 크기를 바꿀 권한이 없어요.");
  checkFits(pool, await poolUsage(pool.id, server.id), want);
  const cur = await db.query.plans.findFirst({ where: eq(t.plans.id, server.planId) });
  if (!cur) throw new Error("서버 구성을 찾을 수 없어요.");
  await db.update(t.plans).set({ ...want, name: `사양 서버 (${want.memoryMb}MB)` }).where(eq(t.plans.id, cur.id));
  await applyLimits(server);
  await logActivity({ serverId, userId, action: "server.pool_resized", meta: { from: { memoryMb: cur.memoryMb, diskMb: cur.diskMb, cpuPercent: cur.cpuPercent }, to: want } });
}

/** 풀 갱신: 풀과 안의 모든 서버 기간을 함께 연장 */
export async function extendPool(poolId: string, days: number, actorId: string | null, reason: string) {
  const pool = await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, poolId) });
  if (!pool) throw new Error("사양을 찾을 수 없어요.");
  const base = pool.expiresAt > new Date() ? pool.expiresAt.getTime() : Date.now();
  const expiresAt = new Date(base + days * DAY);
  await db.update(t.resourcePools).set({ expiresAt }).where(eq(t.resourcePools.id, poolId));
  const servers = await db.select({ id: t.servers.id, status: t.servers.status }).from(t.servers).where(and(eq(t.servers.poolId, poolId), ne(t.servers.status, "DELETED")));
  for (const s of servers) await extendServer(s.id, days, actorId, reason).catch(() => undefined);
  // 서로 어긋나지 않게 풀 만료일로 맞춘다
  await db.update(t.servers).set({ expiresAt }).where(and(eq(t.servers.poolId, poolId), ne(t.servers.status, "DELETED")));
  await logActivity({ userId: actorId, action: "pool.renewed", meta: { poolId, days, reason, expiresAt } });
}

// ───── 사양 늘리기 (추가금 결제) ─────
/**
 * 지금 사양에서 RAM 을 늘릴 때 낼 돈: (새 사양 월 요금 - 지금 월 요금) × 남은 날 / 30. CPU 는 RAM 을 따라간다.
 * 만료일은 그대로. 저장공간은 새 요금제가 더 크면 그만큼 늘린다 (DB). 사양 주인만 늘릴 수 있다.
 */
export async function quotePoolUpgrade(userId: string, poolId: string, want: { memoryMb: number }) {
  const pool = await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, poolId) });
  if (!pool || pool.ownerId !== userId) throw new Error("내 서버만 늘릴 수 있어요.");
  if (pool.expiresAt < new Date()) throw new Error("만료된 사양은 먼저 연장해 주세요.");
  const category = await poolCategory(poolId);
  if (!tierFor(category, want.memoryMb)) throw new Error("고를 수 없는 크기예요.");
  if (want.memoryMb < pool.memoryMb) throw new Error("줄이기는 할 수 없어요.");
  if (want.memoryMb === pool.memoryMb) throw new Error("늘릴 만큼 골라 주세요.");
  const monthly = (m: number) => monthlyKrw(m, pool.cpuPercent, category);
  const days = Math.max(1, Math.ceil((pool.expiresAt.getTime() - Date.now()) / DAY));
  const raw = ((monthly(want.memoryMb) - monthly(pool.memoryMb)) * days) / POOL_PERIOD_DAYS;
  return { krw: raw <= 0 ? 0 : Math.max(10, Math.ceil(raw / 10) * 10), days };
}

export async function upgradePool(poolId: string, want: { memoryMb: number }, actorId: string | null, reason: string) {
  const pool = await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, poolId) });
  if (!pool) throw new Error("사양을 찾을 수 없어요.");
  // 결제 사이에 다른 결제로 이미 더 커졌으면 큰 쪽을 남긴다
  const memoryMb = Math.max(pool.memoryMb, want.memoryMb);
  const tier = tierFor(await poolCategory(poolId), memoryMb);
  const cpuPercent = Math.max(pool.cpuPercent, tier?.cpuPercent ?? cpuForRam(memoryMb)), diskMb = Math.max(pool.diskMb, tier?.diskMb ?? 0);
  await db.update(t.resourcePools).set({ memoryMb, cpuPercent, diskMb }).where(eq(t.resourcePools.id, poolId));
  await logActivity({ userId: actorId, action: "pool.upgraded", meta: { poolId, from: { memoryMb: pool.memoryMb, cpuPercent: pool.cpuPercent, diskMb: pool.diskMb }, to: { memoryMb, cpuPercent, diskMb }, reason } });
  await growPoolServer(poolId);
}

/**
 * 늘어난 사양을 서버에 실제로 넣는다: 남은 만큼을 가장 큰 서버(같으면 먼저 만든 것)에 준다.
 * 게임 패널에 닿지 않으면 원래대로 두고 false. 워커(syncPoolServers)가 다시 한다.
 */
export async function growPoolServer(poolId: string): Promise<boolean> {
  const pool = await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, poolId) });
  if (!pool) return false;
  const rows = await db.select({ server: t.servers, plan: t.plans }).from(t.servers).innerJoin(t.plans, eq(t.plans.id, t.servers.planId))
    .where(and(eq(t.servers.poolId, poolId), ne(t.servers.status, "DELETED"))).orderBy(desc(t.plans.memoryMb), t.servers.createdAt);
  const top = rows[0];
  if (!top) return true; // 아직 서버가 없으면 만들 때 다 쓴다
  const used = await poolUsage(poolId), cur = top.plan;
  const next: Spec = {
    memoryMb: cur.memoryMb + Math.max(0, pool.memoryMb - used.memoryMb),
    diskMb: cur.diskMb + Math.max(0, pool.diskMb - used.diskMb),
    cpuPercent: cur.cpuPercent + Math.max(0, pool.cpuPercent - used.cpuPercent),
  };
  if (next.memoryMb === cur.memoryMb && next.diskMb === cur.diskMb && next.cpuPercent === cur.cpuPercent) return true;
  const before = { memoryMb: cur.memoryMb, diskMb: cur.diskMb, cpuPercent: cur.cpuPercent };
  await db.update(t.plans).set({ ...next, name: `사양 서버 (${next.memoryMb}MB)` }).where(eq(t.plans.id, cur.id));
  try { await applyLimits(top.server); }
  catch (e) {
    await db.update(t.plans).set({ ...before, name: cur.name }).where(eq(t.plans.id, cur.id));
    await systemLog("error", "pools", "늘어난 사양을 서버에 넣지 못했어요. 잠시 뒤 다시 해요", { poolId, serverId: top.server.id, e: String(e) });
    return false;
  }
  await logActivity({ serverId: top.server.id, action: "server.pool_resized", meta: { from: before, to: next } });
  return true;
}

/** (워커) 산 사양보다 작은 채로 남은 서버를 맞춘다. 함께 쓰거나 서버가 여럿인 사양은 일부러 나눠 둔 것일 수 있어 건드리지 않는다 */
export async function syncPoolServers() {
  const rows = await db.select({ id: t.resourcePools.id }).from(t.resourcePools)
    .innerJoin(t.servers, and(eq(t.servers.poolId, t.resourcePools.id), eq(t.servers.status, "ACTIVE"))).innerJoin(t.plans, eq(t.plans.id, t.servers.planId))
    .where(and(gt(t.resourcePools.expiresAt, new Date()),
      sql`(${t.plans.memoryMb} < ${t.resourcePools.memoryMb} or ${t.plans.diskMb} < ${t.resourcePools.diskMb} or ${t.plans.cpuPercent} < ${t.resourcePools.cpuPercent})`,
      sql`(select count(*) from servers x where x.pool_id = ${t.resourcePools.id} and x.status <> 'DELETED') = 1`,
      sql`not exists (select 1 from pool_members m where m.pool_id = ${t.resourcePools.id})`)).limit(50);
  for (const r of rows) await growPoolServer(r.id);
}

// ───── 저장공간 무료 추가 (20GB 씩, 최대 100GB) ─────
export const STORAGE_STEP_MB = 20 * 1024;
export const STORAGE_MAX_MB = 100 * 1024;
export const STORAGE_AUTO_PCT = 80;

/** 사양 안 서버들이 실제로 쓰는 디스크 (지금 값 → 안 되면 최근 측정값) */
// 목록을 열 때마다 패널에 묻지 않도록 1분 동안 기억한다
const diskCache = new Map<string, { at: number; mb: number }>();

export async function poolDiskUsedMb(poolId: string, opts: { fresh?: boolean } = {}): Promise<number> {
  const hit = diskCache.get(poolId);
  if (!opts.fresh && hit && Date.now() - hit.at < 60_000) return hit.mb;
  const mb = await measureDisk(poolId);
  diskCache.set(poolId, { at: Date.now(), mb });
  return mb;
}

async function measureDisk(poolId: string): Promise<number> {
  const servers = await db.select().from(t.servers).where(and(eq(t.servers.poolId, poolId), ne(t.servers.status, "DELETED")));
  // 서버들을 한꺼번에 묻는다
  const each = await Promise.all(servers.map(async (s) => {
    const live = await ops.resources(s).then((x) => x.diskMb).catch(() => null);
    if (live !== null) return live;
    const [last] = await db.select({ d: t.resourceSamples.diskMb }).from(t.resourceSamples)
      .where(and(eq(t.resourceSamples.serverId, s.id), gt(t.resourceSamples.createdAt, new Date(Date.now() - 30 * 60_000))))
      .orderBy(desc(t.resourceSamples.createdAt)).limit(1);
    return last?.d ?? 0;
  }));
  return Math.round(each.reduce((a, b) => a + b, 0));
}

/** DB 는 요금제에 적힌 저장공간만 쓴다. DB 가 하나라도 든 사양은 무료로 늘리지 않는다 */
async function assertCanGrow(poolId: string) {
  const dbServer = await db.query.servers.findFirst({ where: and(eq(t.servers.poolId, poolId), eq(t.servers.category, "DATABASE"), ne(t.servers.status, "DELETED")), columns: { id: true } });
  if (dbServer || (await poolCategory(poolId)) === "DATABASE") throw new Error("데이터베이스는 요금제에 적힌 저장공간만 쓸 수 있어요. 더 필요하면 큰 요금제로 올려 주세요.");
}

async function grantStorage(poolId: string) {
  await db.update(t.resourcePools).set({ diskMb: sql`least(${t.resourcePools.diskMb} + ${STORAGE_STEP_MB}, ${STORAGE_MAX_MB})` }).where(eq(t.resourcePools.id, poolId));
  diskCache.delete(poolId);
  await growPoolServer(poolId);
}

/** 저장공간 +20GB: 실제로 80% 넘게 쓰면 바로 늘려 준다 (그 전에는 버튼이 안 보인다) */
export async function requestStorage(userId: string, poolId: string) {
  const { pool } = await poolAccess(userId, poolId);
  await assertCanGrow(poolId);
  if (pool.diskMb >= STORAGE_MAX_MB) throw new Error("저장공간은 최대 100GB 까지예요.");
  const pending = await db.query.storageRequests.findFirst({ where: and(eq(t.storageRequests.poolId, poolId), eq(t.storageRequests.status, "PENDING")) });
  if (pending) throw new Error("이미 검토 중인 신청이 있어요.");
  const used = await poolDiskUsedMb(poolId, { fresh: true });
  const usagePct = Math.min(100, Math.round((used / pool.diskMb) * 100));
  if (usagePct < STORAGE_AUTO_PCT) throw new Error(`지금 ${usagePct}% 쓰는 중이에요. 80% 넘게 쓰면 바로 늘려 드려요.`);
  const auto = true;
  const [req] = await db.insert(t.storageRequests).values({ poolId, userId, amountMb: STORAGE_STEP_MB, usagePct, auto, status: auto ? "APPROVED" : "PENDING", decidedAt: auto ? new Date() : null }).returning();
  if (auto) await grantStorage(poolId);
  else await notify("admin", "저장공간 추가 신청", `사양 ${poolId} · 사용량 ${usagePct}% · 관리자 > 저장공간 신청에서 확인해 주세요.`).catch(() => undefined);
  await logActivity({ userId, action: auto ? "pool.storage_auto" : "pool.storage_requested", meta: { poolId, usagePct } });
  return { status: req!.status, usagePct, auto };
}

/** 관리자 승인/거절 */
export async function decideStorage(adminId: string, requestId: string, approve: boolean) {
  if (approve) { const r = await db.query.storageRequests.findFirst({ where: eq(t.storageRequests.id, requestId) }); if (r) await assertCanGrow(r.poolId); }
  const [req] = await db.update(t.storageRequests).set({ status: approve ? "APPROVED" : "REJECTED", decidedBy: adminId, decidedAt: new Date() })
    .where(and(eq(t.storageRequests.id, requestId), eq(t.storageRequests.status, "PENDING"))).returning();
  if (!req) throw new Error("이미 처리된 신청이에요.");
  if (approve) await grantStorage(req.poolId);
  await db.insert(t.userMessages).values({ userId: req.userId, title: approve ? "저장공간이 늘었어요" : "저장공간 신청 결과", body: approve ? "사양 저장공간이 20GB 늘었어요." : "이번 저장공간 추가 신청은 승인되지 않았어요. 사용량이 80%를 넘으면 바로 늘어나요." });
  await logActivity({ userId: adminId, action: approve ? "admin.storage_approved" : "admin.storage_rejected", meta: { requestId } });
  return req;
}

/** 사양별 저장공간 신청 상태 */
export async function storageState(poolIds: string[]) {
  if (!poolIds.length) return new Map<string, boolean>();
  const rows = await db.select({ poolId: t.storageRequests.poolId }).from(t.storageRequests).where(and(inArray(t.storageRequests.poolId, poolIds), eq(t.storageRequests.status, "PENDING")));
  return new Map(rows.map((r) => [r.poolId, true]));
}
