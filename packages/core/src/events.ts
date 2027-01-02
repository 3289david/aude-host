// 이벤트: 결제 때 자동으로 붙는 할인 + 한 번씩 받는 쿠폰
// - 크리스마스 특가: 12월 1일 ~ 25일(한국 시간) 유료 서버 주문 10%
// - 첫 유료 서버 50%: 휴대폰 인증한 사람의 첫 유료 서버 구매 (같은 번호로는 한 번)
// - 체험 기간 혜택: 서버를 열기 전에 가입한 사람은 30일 6,000원 이하 첫 유료 서버가 한 달 무료 (휴대폰 번호마다 한 번, launch.ts)
// - 후기 쓰기(승인되면) 20% · 서버 자랑하기 10% · 디스코드 참여 10% 쿠폰: 사람마다 한 번
// 할인은 겹치지 않고 가장 큰 것 하나만 쓴다 (이벤트 할인 · 내 쿠폰 · 입력한 쿠폰 중).
// 쿠폰은 서버 하나에 한 번만 쓸 수 있다 (새로 살 때든 연장 · 업그레이드 때든 한 번).
import { randomBytes } from "node:crypto";
import { db, t, eq, and, inArray, isNull, gt, or, desc, ne, sql } from "@aude/db";
import { freeMonth, launchState } from "./launch";
import type { OrderType } from "./billing";

/** 유료 서버 주문 (포인트 충전 등은 이벤트 대상이 아니다) */
export const SERVER_ORDER_TYPES: OrderType[] = ["NEW_SERVER", "RENEWAL", "UPGRADE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE"];
const NEW_SERVER_TYPES: OrderType[] = ["NEW_SERVER", "POOL"];

export const XMAS_PERCENT = 10;
export const FIRST_SERVER_PERCENT = 50;
const OPEN_KIND = "open-first";
export const OPEN_LABEL = "미리 가입 1개월 무료";
export type RewardKind = "review" | "showcase" | "discord";
export const REWARDS: Record<RewardKind, { percent: number; days: number; title: string }> = {
  review: { percent: 20, days: 90, title: "후기 쓰기" },
  showcase: { percent: 10, days: 90, title: "서버 자랑하기" },
  discord: { percent: 10, days: 90, title: "디스코드 참여" },
};

/** 한국 시간 기준 날짜 */
function kst(d = new Date()) {
  const k = new Date(d.getTime() + 9 * 3600_000);
  return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate() };
}

/** 크리스마스 특가 기간이면 끝나는 때(한국 시간 12월 26일 0시), 아니면 null */
export function xmasUntil(now = new Date()): Date | null {
  const { y, m, d } = kst(now);
  if (m !== 12 || d > 25) return null;
  return new Date(Date.UTC(y, 11, 26) - 9 * 3600_000);
}

/** 같은 휴대폰 번호를 쓴 적 있는 계정들 (탈퇴하고 다시 가입한 것 포함) */
async function samePerson(userId: string, phoneHash: string | null) {
  const same = phoneHash ? await db.select({ id: t.users.id }).from(t.users).where(eq(t.users.phoneHash, phoneHash)) : [];
  // 탈퇴하면 계정의 번호는 지워지지만 인증 기록은 남는다: 탈퇴 후 다시 가입해서 할인을 또 받지 못하게
  const past = phoneHash ? await db.select({ id: t.phoneVerifications.userId }).from(t.phoneVerifications).where(eq(t.phoneVerifications.phoneHash, phoneHash)) : [];
  return [...new Set([userId, ...same.map((x) => x.id), ...past.map((x) => x.id).filter((x): x is string => !!x)])].sort();
}

/** 첫 유료 서버 할인을 받을 수 있는지 (휴대폰 인증 필요, 같은 번호로 산 적 있으면 안 됨) */
export async function firstServerEligible(userId: string): Promise<"ok" | "phone" | "used"> {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { phoneVerifiedAt: true, phoneHash: true } });
  if (!u?.phoneVerifiedAt) return "phone";
  const ids = await samePerson(userId, u.phoneHash);
  // 체험 기간 무료를 받았으면 그게 첫 서버다
  const [opened] = await db.select({ id: t.eventRewards.id }).from(t.eventRewards).where(and(inArray(t.eventRewards.userId, ids), eq(t.eventRewards.kind, OPEN_KIND))).limit(1);
  if (opened) return "used";
  const [bought] = await db.select({ id: t.orders.id }).from(t.orders)
    .where(and(inArray(t.orders.userId, ids), inArray(t.orders.type, NEW_SERVER_TYPES), inArray(t.orders.status, ["PAID", "FULFILLED"]), gt(t.orders.amountKrw, 0))).limit(1);
  if (bought) return "used";
  // 반값 주문을 여러 개 만들어 두고 한꺼번에 결제하지 못하게: 반값이 붙은 결제 대기 주문이 있으면 그걸 먼저
  const [pending] = await db.select({ id: t.orders.id }).from(t.orders)
    .where(and(inArray(t.orders.userId, ids), eq(t.orders.status, "PENDING"), gt(t.orders.expiresAt, new Date()), sql`${t.orders.payload}->>'discountLabel' like ${FIRST_SERVER_LABEL + "%"}`)).limit(1);
  return pending ? "used" : "ok";
}

const FIRST_SERVER_LABEL = "첫 유료 서버";

/** 체험 기간 무료를 쓴다. 동시에 여러 번 눌러도 한 번만 된다. 되돌릴 때 쓸 ID, 이미 썼으면 null */
export async function claimOpen(userId: string): Promise<string | null> {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { phoneHash: true } });
  // 같은 번호의 계정들은 모두 같은 자리 하나를 쓴다
  const [owner] = await samePerson(userId, u?.phoneHash ?? null);
  const [row] = await db.insert(t.eventRewards).values({ userId: owner!, kind: OPEN_KIND }).onConflictDoNothing().returning({ id: t.eventRewards.id });
  return row?.id ?? null;
}
export const releaseOpen = (id: string) => db.delete(t.eventRewards).where(eq(t.eventRewards.id, id));

/** 결제 대기 중인 주문에 이미 붙은 쿠폰 (같은 쿠폰으로 주문을 여러 개 만들어 한 번에 결제하지 못하게) */
export async function couponsInPendingOrders(userId: string): Promise<Set<string>> {
  const rows = await db.select({ c: t.orders.couponId }).from(t.orders)
    .where(and(eq(t.orders.userId, userId), eq(t.orders.status, "PENDING"), gt(t.orders.expiresAt, new Date()), sql`${t.orders.couponId} is not null`));
  return new Set(rows.map((r) => r.c!).filter(Boolean));
}

export type Discount = { krw: number; label: string; couponId: string | null };

/** 쿠폰은 서버 하나에 한 번만: 이 서버(사양)에 쿠폰을 쓴 결제가 이미 있는지. 새 서버 주문은 아직 서버가 없으니 false */
export async function couponUsedOn(payload: { serverId?: string; poolId?: string } | undefined): Promise<boolean> {
  const id = payload?.poolId ?? payload?.serverId;
  if (!id) return false;
  const [row] = await db.select({ id: t.orders.id }).from(t.orders).where(and(
    sql`${t.orders.couponId} is not null`, inArray(t.orders.status, ["PAID", "FULFILLED"]),
    or(sql`${t.orders.payload}->>'poolId' = ${id}`, sql`${t.orders.payload}->>'serverId' = ${id}`),
  )).limit(1);
  return !!row;
}

/** 이 주문에 붙일 할인: 이벤트 할인과 쓸 수 있는 내 쿠폰 중 가장 큰 것 (입력한 쿠폰이 있으면 그것도 비교) */
export async function bestDiscount(userId: string, type: OrderType, amount: number, typed?: { couponId: string; krw: number } | null, payload?: { serverId?: string; poolId?: string }): Promise<Discount> {
  const options: Discount[] = [];
  // 이 서버에 이미 쿠폰을 썼으면 쿠폰은 빼고 이벤트 할인만
  const noCoupon = await couponUsedOn(payload);
  if (typed && !noCoupon) options.push({ krw: typed.krw, label: "쿠폰", couponId: typed.couponId });
  if (amount > 0 && SERVER_ORDER_TYPES.includes(type)) {
    if (xmasUntil()) options.push({ krw: Math.floor((amount * XMAS_PERCENT) / 100), label: `크리스마스 특가 ${XMAS_PERCENT}%`, couponId: null });
    if (NEW_SERVER_TYPES.includes(type) && (await firstServerEligible(userId)) === "ok") {
      const month = await freeMonth(userId);
      if (month && amount <= month.maxKrw) options.push({ krw: amount, label: OPEN_LABEL, couponId: null });
      options.push({ krw: Math.floor((amount * FIRST_SERVER_PERCENT) / 100), label: `${FIRST_SERVER_LABEL} ${FIRST_SERVER_PERCENT}%`, couponId: null });
    }
    // 내 쿠폰 (친구 초대 · 이벤트로 받은 것): 아직 안 쓰고 안 끝났고 이 주문에 쓸 수 있는 것
    const mine = noCoupon ? [] : await db.select().from(t.coupons).where(and(
      eq(t.coupons.ownerUserId, userId),
      or(isNull(t.coupons.expiresAt), gt(t.coupons.expiresAt, new Date())),
      or(isNull(t.coupons.maxUses), sql`${t.coupons.usedCount} < ${t.coupons.maxUses}`),
    ));
    const pending = mine.length ? await couponsInPendingOrders(userId) : new Set<string>();
    for (const c of mine) {
      if (pending.has(c.id)) continue;
      if (c.appliesTo.length && !c.appliesTo.includes(type)) continue;
      if (amount < c.minAmount) continue;
      const [u] = await db.select({ n: sql<number>`count(*)::int` }).from(t.couponUses).where(and(eq(t.couponUses.couponId, c.id), eq(t.couponUses.userId, userId)));
      if ((u?.n ?? 0) >= c.perUser) continue;
      const krw = Math.min(amount, c.percentOff ? Math.floor((amount * c.percentOff) / 100) : c.amountOff ?? 0);
      options.push({ krw, label: c.percentOff ? `내 쿠폰 ${c.percentOff}%` : "내 쿠폰", couponId: c.id });
    }
  }
  const best = options.sort((a, b) => b.krw - a.krw)[0];
  return best && best.krw > 0 ? { ...best, krw: Math.min(amount, best.krw) } : { krw: 0, label: "", couponId: null };
}

const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code = (p: string) => `${p}-${Array.from(randomBytes(8), (x) => ALPHA[x % ALPHA.length]).join("")}`;

/** 이벤트 쿠폰을 한 번만 준다. 이미 받았으면 null */
export async function grantReward(userId: string, kind: RewardKind): Promise<string | null> {
  const r = REWARDS[kind];
  // 먼저 자리를 잡아서 두 번 지급되지 않게
  const [claimed] = await db.insert(t.eventRewards).values({ userId, kind }).onConflictDoNothing().returning({ id: t.eventRewards.id });
  if (!claimed) return null;
  const c = code("EVT");
  await db.insert(t.coupons).values({
    code: c, percentOff: r.percent, maxUses: 1, perUser: 1, ownerUserId: userId,
    appliesTo: SERVER_ORDER_TYPES, expiresAt: new Date(Date.now() + r.days * 86400_000),
  });
  await db.update(t.eventRewards).set({ couponCode: c }).where(eq(t.eventRewards.id, claimed.id));
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (u) void import("./notices").then((m) => m.notices.rewardCoupon(u, { title: r.title, percent: r.percent, code: c, days: r.days })).catch(() => undefined);
  return c;
}

/** 후기가 승인되면 쓴 사람에게 쿠폰 (실패해도 승인은 그대로) */
export async function rewardReview(reviewId: string) {
  const r = await db.query.reviews.findFirst({ where: eq(t.reviews.id, reviewId), columns: { userId: true, approved: true } });
  if (r?.approved && r.userId) await grantReward(r.userId, "review").catch(() => null);
}

/** 이벤트 페이지: 진행 중인 이벤트와 내 상태 */
export async function myEvents(userId: string) {
  const [rewards, first, me, coupons, launch, early] = await Promise.all([
    db.select({ kind: t.eventRewards.kind }).from(t.eventRewards).where(eq(t.eventRewards.userId, userId)),
    firstServerEligible(userId),
    db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { discordId: true } }),
    db.select({ code: t.coupons.code, percentOff: t.coupons.percentOff, amountOff: t.coupons.amountOff, expiresAt: t.coupons.expiresAt, usedCount: t.coupons.usedCount })
      .from(t.coupons).where(and(eq(t.coupons.ownerUserId, userId), ne(t.coupons.code, ""))).orderBy(desc(t.coupons.createdAt)).limit(30),
    launchState(), freeMonth(userId),
  ]);
  const got = new Set(rewards.map((r) => r.kind));
  const xmas = xmasUntil();
  return {
    xmas: xmas ? { percent: XMAS_PERCENT, until: xmas.toISOString() } : null,
    /** 체험 기간 혜택. launched: 서버를 열어서 지금 쓸 수 있는지 */
    early: !launch.open,
    open: early ? { maxKrw: early.maxKrw, launched: launch.open, state: first } : null,
    firstServer: { percent: FIRST_SERVER_PERCENT, state: first },
    rewards: (Object.keys(REWARDS) as RewardKind[]).map((k) => ({ kind: k, ...REWARDS[k], done: got.has(k) })),
    discordLinked: !!me?.discordId,
    coupons: coupons.map((c) => ({ code: c.code, percentOff: c.percentOff, amountOff: c.amountOff, expiresAt: c.expiresAt, used: c.usedCount > 0 })),
  };
}

// ───── 관리자가 만드는 쿠폰 ─────
const COUPON_USE = { new: ["NEW_SERVER", "POOL"], renew: ["RENEWAL", "POOL_RENEWAL"], upgrade: ["UPGRADE", "POOL_UPGRADE"] } as const satisfies Record<string, OrderType[]>;
export type CouponUse = keyof typeof COUPON_USE;
export type CouponDraft = { percent: number | null; amount: number | null; uses: CouponUse[]; minAmount: number; days: number | null; /** 누구나 쓰는 코드 */ code?: string; maxUses?: number | null; perUser?: number; /** 이 회원들에게 하나씩 직접 준다 */ emails?: string[] };
/** 쿠폰을 만든다. emails 가 있으면 그 회원마다 하나씩 주고 알려 준다 */
export async function makeCoupon(d: CouponDraft): Promise<{ made: number; missing: string[] }> {
  if (!!d.percent === !!d.amount) throw new Error("할인을 %나 원 중 하나로 적어 주세요.");
  if (d.percent && (d.percent < 1 || d.percent > 100)) throw new Error("할인율은 1%부터 100%까지예요.");
  if (!d.uses.length) throw new Error("어디에 쓸 쿠폰인지 골라 주세요.");
  const base = { percentOff: d.percent, amountOff: d.amount, minAmount: d.minAmount, appliesTo: d.uses.flatMap((x) => COUPON_USE[x] as readonly OrderType[]), expiresAt: d.days ? new Date(Date.now() + d.days * 86400_000) : null };
  if (!d.emails) {
    const c = (d.code?.trim() || code("AUDE")).toUpperCase();
    if (!/^[A-Z0-9가-힣-]{3,30}$/.test(c)) throw new Error("쿠폰 번호는 글자와 숫자로 3~30자예요.");
    const [row] = await db.insert(t.coupons).values({ ...base, code: c, maxUses: d.maxUses ?? null, perUser: d.perUser ?? 1 }).onConflictDoNothing().returning({ id: t.coupons.id });
    if (!row) throw new Error("이미 있는 쿠폰 번호예요. 다른 번호를 적어 주세요.");
    return { made: 1, missing: [] };
  }
  const want = [...new Set(d.emails.map((x) => x.trim().toLowerCase()).filter(Boolean))];
  if (!want.length) throw new Error("받을 회원의 이메일을 적어 주세요.");
  if (want.length > 200) throw new Error("한 번에 200명까지 줄 수 있어요.");
  const people = await db.select().from(t.users).where(and(inArray(sql`lower(${t.users.email})`, want), isNull(t.users.deletedAt)));
  if (!people.length) throw new Error("이메일이 같은 회원을 찾지 못했어요.");
  const rows = await db.insert(t.coupons).values(people.map((u) => ({ ...base, code: code("GIFT"), maxUses: 1, perUser: 1, ownerUserId: u.id }))).returning();
  const { notices } = await import("./notices");
  void (async () => { for (const u of people) { const c = rows.find((x) => x.ownerUserId === u.id)!; await notices.giftCoupon(u, { off: d.percent ? `${d.percent}%` : `${d.amount!.toLocaleString("ko-KR")}원`, code: c.code, until: c.expiresAt }).catch(() => undefined); } })();
  const found = new Set(people.map((u) => u.email.toLowerCase()));
  return { made: people.length, missing: want.filter((x) => !found.has(x)) };
}
