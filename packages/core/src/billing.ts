// 주문 생성, 쿠폰, 결제 확정, 자동 이행
import { db, t, eq, and, sql, count } from "@aude/db";
import type { OrderPayload } from "@aude/db/schema";
import { provisionServer, extendServer, changePlan, CapacityError, hasCapacity, PAID_PERIOD_DAYS } from "./provisioning";
import { changePoints, InsufficientPoints } from "./points";
import { assertOn } from "./switches";
import { assertLaunched } from "./launch";
import { quotePool, createPool, createPoolServer, extendPool, poolAccess, poolCategory, quotePoolUpgrade, upgradePool } from "./pools";
import { logActivity, systemLog } from "./activity";
import { notify } from "./discord";
import { fulfillDomain, orderDomains } from "./registrar";
import { wsAccess } from "./workspaces";
import { cardReady } from "./cardPay";
import { isDemo } from "./demo";
import { claimOpen, releaseOpen, OPEN_LABEL, bestDiscount, couponUsedOn, couponsInPendingOrders, SERVER_ORDER_TYPES } from "./events";

/** 결제 전에 보여 줄 금액: 원래 가격 · 할인 · 낼 돈 */
export async function previewOrder(userId: string, type: OrderType, payload: OrderPayload) {
  const amount = await quote(userId, type, payload);
  const d = await bestDiscount(userId, type, amount, null, payload);
  return { amount, discount: d.krw, label: d.label, total: amount - d.krw };
}

export type OrderType = "NEW_SERVER" | "RENEWAL" | "UPGRADE" | "AI_CREDIT" | "POINT_CHARGE" | "POOL" | "POOL_RENEWAL" | "POOL_UPGRADE" | "DOMAIN";
export type PaymentMethod = "BANK_TRANSFER" | "GROBLE" | "CRYPTO" | "POINTS" | "FREE" | "CARD";
type OrderRow = typeof t.orders.$inferSelect;

const DAY = 86_400_000;
export const ORDER_TTL_HOURS = 24;

export function aiCreditPriceKrw(): number {
  return Number(process.env.AI_CREDIT_PRICE_KRW ?? 10);
}
export function pointPriceKrw(): number {
  return Number(process.env.POINT_PRICE_KRW ?? 1);
}

/** 주문 금액 계산 (쿠폰 적용 전) */
export async function quote(userId: string, type: OrderType, payload: OrderPayload): Promise<number> {
  switch (type) {
    case "NEW_SERVER": {
      const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, payload.planId ?? "") });
      if (!plan || !plan.active) throw new Error("플랜을 찾을 수 없어요.");
      if (plan.isFree) throw new Error("무료 플랜은 주문 없이 생성해요.");
      return plan.priceKrw;
    }
    case "RENEWAL": {
      const server = await db.query.servers.findFirst({ where: eq(t.servers.id, payload.serverId ?? "") });
      if (!server || server.ownerId !== userId) throw new Error("서버를 찾을 수 없어요.");
      const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, server.planId) });
      if (server.poolId) throw new Error("사양 서버는 사양 단위로 갱신하세요.");
      if (!plan || plan.isFree) throw new Error("무료 서버는 무료 갱신을 사용하세요.");
      return plan.priceKrw;
    }
    case "UPGRADE": {
      const server = await db.query.servers.findFirst({ where: eq(t.servers.id, payload.serverId ?? "") });
      if (!server || server.ownerId !== userId) throw new Error("서버를 찾을 수 없어요.");
      if (server.poolId) throw new Error("사양 서버는 사양 안에서 크기를 조정하세요.");
      const cur = await db.query.plans.findFirst({ where: eq(t.plans.id, server.planId) });
      const next = await db.query.plans.findFirst({ where: eq(t.plans.id, payload.newPlanId ?? "") });
      if (!cur || !next || !next.active) throw new Error("플랜을 찾을 수 없어요.");
      const remainingDays = Math.max(0, (server.expiresAt.getTime() - Date.now()) / DAY);
      if (next.backend !== server.backend || next.category !== server.category) throw new Error("같은 종류의 플랜으로만 변경할 수 있어요.");
      if (next.isFree && !cur.isFree) throw new Error("무료 플랜으로는 바꿀 수 없어요.");
      const diff = next.priceKrw - cur.priceKrw;
      if (diff <= 0) return 0; // 다운그레이드는 무료 (잔여기간 환불 없음)
      if (cur.isFree) return next.priceKrw; // 무료 → 유료는 30일 신규 결제
      return Math.ceil((diff * remainingDays) / PAID_PERIOD_DAYS / 10) * 10;
    }
    case "POOL": {
      // 가격은 만들 서버 종류(앱)에 따라 다르다
      const egg = payload.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, payload.eggId), columns: { category: true, enabled: true } }) : null;
      if (!egg || !egg.enabled) throw new Error("만들 서버 종류를 골라 주세요.");
      return quotePool({ memoryMb: Number(payload.memoryMb), diskMb: Number(payload.diskMb), cpuPercent: Number(payload.cpuPercent) }, { category: egg?.category });
    }
    case "POOL_RENEWAL": {
      const { pool } = await poolAccess(userId, payload.poolId ?? ""); // 공유받은 사람도 갱신(결제)할 수 있다
      return quotePool(pool, { renewal: true, category: await poolCategory(pool.id) });
    }
    case "POOL_UPGRADE":
      return (await quotePoolUpgrade(userId, payload.poolId ?? "", { memoryMb: Number(payload.memoryMb) })).krw;
    case "DOMAIN": {
      if (payload.renewZoneId) return (await import("./domainCare")).quoteRenewal(payload.renewZoneId, userId, Math.max(1, Math.min(10, Math.round(payload.years ?? 1))));
      const plan = await orderDomains(payload.domains?.length ? payload.domains : [payload.domain ?? ""], payload.years ?? 1);
      if (payload.workspaceId) await wsAccess(payload.workspaceId, { id: userId }, "BILLING");
      if (plan.label) payload.discountLabel = `${plan.label} ${plan.pct}%`;
      return plan.total;
    }
    case "AI_CREDIT":
      throw new Error("AI 는 무료예요. 따로 살 필요가 없어요.");
    case "POINT_CHARGE": {
      const points = Math.floor(payload.points ?? 0);
      if (points < 1000) throw new Error("포인트는 1,000 이상 충전할 수 있어요.");
      return points * pointPriceKrw();
    }
  }
}

export async function validateCoupon(userId: string, code: string, type: OrderType, amount: number) {
  const c = await db.query.coupons.findFirst({ where: eq(t.coupons.code, code.trim().toUpperCase()) });
  if (!c) throw new Error("존재하지 않는 쿠폰이에요.");
  // 포인트는 돈처럼 쓰이니 할인해서 살 수 없다
  if (!SERVER_ORDER_TYPES.includes(type)) throw new Error("이 주문에는 사용할 수 없는 쿠폰이에요.");
  if (c.ownerUserId && c.ownerUserId !== userId) throw new Error("본인 쿠폰만 사용할 수 있어요.");
  if (c.expiresAt && c.expiresAt < new Date()) throw new Error("만료된 쿠폰이에요.");
  if (c.maxUses !== null && c.usedCount >= c.maxUses) throw new Error("사용 한도를 초과한 쿠폰이에요.");
  if (c.appliesTo.length > 0 && !c.appliesTo.includes(type)) throw new Error("이 주문에는 사용할 수 없는 쿠폰이에요.");
  if (amount < c.minAmount) throw new Error(`최소 주문 금액 ${c.minAmount.toLocaleString()}원 이상에서 사용 가능해요.`);
  const [u] = await db.select({ n: count() }).from(t.couponUses).where(and(eq(t.couponUses.couponId, c.id), eq(t.couponUses.userId, userId)));
  if ((u?.n ?? 0) >= c.perUser) throw new Error("이미 사용한 쿠폰이에요.");
  if ((await couponsInPendingOrders(userId)).has(c.id)) throw new Error("이 쿠폰을 쓴 결제 대기 주문이 있어요. 그 주문을 결제하거나 취소해 주세요.");
  const discount = Math.min(amount, c.percentOff ? Math.floor((amount * c.percentOff) / 100) : c.amountOff ?? 0);
  return { coupon: c, discount };
}

export async function createOrder(input: { userId: string; type: OrderType; method: PaymentMethod; payload: OrderPayload; couponCode?: string; depositorName?: string }) {
  const user = await db.query.users.findFirst({ where: eq(t.users.id, input.userId) });
  if (!user) throw new Error("사용자 없음");
  if (user.banned) throw new Error("이용이 제한된 계정이에요.");
  // 새 서버 · 새 도메인만 막는다. 연장이나 포인트 충전까지 막으면 쓰던 서버가 멈춘다
  if (["NEW_SERVER", "POOL", "DOMAIN"].includes(input.type) && !input.payload.renewZoneId) await assertOn("order");
  // 체험 기간에는 가입만 받는다
  if (input.type === "NEW_SERVER" || input.type === "POOL") await assertLaunched(input.userId);
  if (input.method === "POINTS" && input.type === "POINT_CHARGE") throw new Error("포인트로 포인트를 충전할 수 없어요.");
  // 데모는 실제 돈을 받지 않는다. 가입할 때 받은 체험 포인트로만 산다
  if (isDemo() && (input.method !== "POINTS" || input.type === "POINT_CHARGE")) throw new Error("데모에서는 실제 결제를 받지 않아요. 체험 포인트로 결제해 주세요.");
  const amount = await quote(input.userId, input.type, input.payload);
  // 입력한 쿠폰 · 내 쿠폰 · 이벤트 할인 중 가장 큰 것 하나 (겹치지 않는다)
  const typed = input.couponCode ? await validateCoupon(input.userId, input.couponCode, input.type, amount) : null;
  if (typed && (await couponUsedOn(input.payload))) throw new Error("이 서버에는 이미 쿠폰을 썼어요. 쿠폰은 서버 하나에 한 번만 쓸 수 있어요.");
  const best = await bestDiscount(input.userId, input.type, amount, typed ? { couponId: typed.coupon.id, krw: typed.discount } : null, input.payload);
  const discount = best.krw;
  const couponId = best.couponId;
  if (best.label) input.payload = { ...input.payload, discountLabel: best.label };
  const total = amount - discount;
  // 포인트가 모자라면 주문을 만들기 전에 알린다 (대기 주문이 남아 쿠폰이 묶이지 않게)
  if (total > 0 && input.method === "POINTS" && user.points < total) throw new InsufficientPoints();
  if (total > 0 && input.method === "BANK_TRANSFER" && !input.depositorName?.trim()) throw new Error("입금자명을 입력하세요.");
  // "카드"는 카드 결제창(토스페이먼츠)이 설정돼 있으면 그쪽, 아니면 예전 결제 링크로
  if (input.method === "GROBLE" || input.method === "CARD") input.method = cardReady() ? "CARD" : "GROBLE";

  // 체험 기간 무료는 한 사람에 한 번: 주문을 만들기 전에 자리를 먼저 잡는다
  const claim = best.label === OPEN_LABEL ? await claimOpen(input.userId) : null;
  if (best.label === OPEN_LABEL && !claim) throw new Error("1개월 무료는 한 번만 받을 수 있어요.");

  const [order] = await db
    .insert(t.orders)
    .values({
      userId: input.userId,
      type: input.type,
      method: total === 0 ? "FREE" : input.method,
      amountKrw: total,
      discountKrw: discount,
      payload: input.payload,
      depositorName: input.depositorName?.trim() || null,
      couponId,
      expiresAt: new Date(Date.now() + ORDER_TTL_HOURS * 3600_000),
    })
    .returning().catch(async (e) => { if (claim) await releaseOpen(claim).catch(() => undefined); throw e; });
  if (!order) throw new Error("주문 생성 실패");

  // 선주문: 신규 서버인데 수용량이 없으면 대기열에 등록 (결제는 그대로 받음)
  if (input.type === "NEW_SERVER" && input.payload.planId && !(await hasCapacity(input.payload.planId))) {
    await db.insert(t.preorders).values({ userId: input.userId, orderId: order.id, planId: input.payload.planId });
  }

  if (total === 0) return markPaid(order.id, "free");
  if (input.method === "POINTS") {
    try { await changePoints(input.userId, -total, "order.points", order.id); }
    catch (e) {
      await db.update(t.orders).set({ status: "CANCELLED" }).where(eq(t.orders.id, order.id));
      await db.update(t.preorders).set({ status: "CANCELLED" }).where(eq(t.preorders.orderId, order.id));
      if (claim) await releaseOpen(claim).catch(() => undefined);
      throw e;
    }
    return markPaid(order.id, "points");
  }
  return order;
}

/**
 * 업그레이드 주문을 만든 뒤 기간을 늘리거나 크기를 바꿔서 지금 가격이 더 비싸졌는지.
 * 그대로 해 주면 하루치 값으로 한 달치를 받게 된다
 */
export async function upgradeStale(order: OrderRow): Promise<boolean> {
  if ((order.type !== "UPGRADE" && order.type !== "POOL_UPGRADE") || order.payload.applied) return false;
  try { return (await quote(order.userId, order.type, order.payload)) > order.amountKrw + order.discountKrw; }
  catch (e) { if (e instanceof Error && /[가-힣]/.test(e.message)) return true; throw e; } // DB 오류 같은 것이면 돌려주지 않고 나중에 다시
}

/** 낸 돈을 포인트로 돌려주고 주문을 닫는다 (업그레이드를 해 줄 수 없을 때) */
async function refundAsPoints(order: OrderRow): Promise<OrderRow> {
  const [o] = await db.update(t.orders).set({ status: "CANCELLED", failReason: "주문한 뒤 기간이나 크기가 바뀌어서 포인트로 돌려드렸어요." }).where(and(eq(t.orders.id, order.id), eq(t.orders.status, "PAID"))).returning();
  if (!o) return (await db.query.orders.findFirst({ where: eq(t.orders.id, order.id) }))!;
  const points = Math.floor(order.amountKrw / pointPriceKrw());
  try { if (points > 0) await changePoints(order.userId, points, "refund", order.id, { dedupe: true }); }
  catch (e) { await db.update(t.orders).set({ status: "PAID" }).where(eq(t.orders.id, order.id)); throw e; } // 돌려주지 못했으면 워커가 다시 한다
  if (order.couponId) {
    const back = await db.delete(t.couponUses).where(eq(t.couponUses.orderId, order.id)).returning({ id: t.couponUses.id });
    if (back.length) await db.update(t.coupons).set({ usedCount: sql`greatest(${t.coupons.usedCount} - 1, 0)` }).where(eq(t.coupons.id, order.couponId));
  }
  await db.insert(t.userMessages).values({ userId: order.userId, title: "업그레이드하지 못했어요", body: `주문한 뒤 서버의 기간이나 크기가 바뀌어서 업그레이드하지 않았어요.${points > 0 ? ` 낸 돈은 ${points.toLocaleString()} 포인트로 돌려드렸어요.` : ""} 지금 가격으로 다시 주문해 주세요.` });
  await notify("payment", "업그레이드 주문 포인트 환불", `주문 ${order.id} / ${order.amountKrw.toLocaleString()}원`).catch(() => undefined);
  return o;
}

/** 결제 확정 (멱등). 확정 후 이행 시도 */
export async function markPaid(orderId: string, source: string): Promise<OrderRow> {
  const [o] = await db
    .update(t.orders)
    .set({ status: "PAID", paidAt: new Date() })
    .where(and(eq(t.orders.id, orderId), sql`${t.orders.status} in ('PENDING','EXPIRED')`))
    .returning();
  const order = o ?? (await db.query.orders.findFirst({ where: eq(t.orders.id, orderId) }));
  if (!order) throw new Error("주문 없음");
  if (!o) return order; // 이미 처리됨
  if (order.couponId) {
    await db.insert(t.couponUses).values({ couponId: order.couponId, userId: order.userId, orderId: order.id });
    await db.update(t.coupons).set({ usedCount: sql`${t.coupons.usedCount} + 1` }).where(eq(t.coupons.id, order.couponId));
  }
  await logActivity({ userId: order.userId, action: "order.paid", meta: { orderId, source, amount: order.amountKrw } });
  await notify("payment", "결제 확인", `${order.type} / ${order.amountKrw.toLocaleString()}원 (${source})`, [{ name: "주문", value: order.id }]);
  // 거래명세서를 메일로 (기다리지 않는다: 메일이 늦어도 서버는 바로 만든다)
  if (order.amountKrw > 0) void import("./taxDocs").then((m) => m.sendStatement(order.id)).catch(() => undefined);
  return fulfillOrder(order.id);
}

/** 이행 (멱등). 선주문 대기 중이면 PAID 상태 유지 */
export async function fulfillOrder(orderId: string): Promise<OrderRow> {
  const order = await db.query.orders.findFirst({ where: eq(t.orders.id, orderId) });
  if (!order) throw new Error("주문 없음");
  if (order.status !== "PAID") return order;
  const p = order.payload;
  if (await upgradeStale(order)) return refundAsPoints(order);
  try {
    switch (order.type) {
      case "NEW_SERVER": {
        const pre = await db.query.preorders.findFirst({ where: eq(t.preorders.orderId, order.id) });
        if (pre && pre.status === "WAITING" && !(await hasCapacity(pre.planId))) return order;
        const server = await provisionServer({ userId: order.userId, planId: p.planId!, name: p.serverName ?? "My Server", eggId: p.eggId, presetId: p.presetId, nodeId: p.nodeId, workspaceId: p.workspaceId });
        if (pre) await db.update(t.preorders).set({ status: "FULFILLED", fulfilledAt: new Date() }).where(eq(t.preorders.id, pre.id));
        await db.update(t.orders).set({ payload: { ...p, serverId: server.id } }).where(eq(t.orders.id, order.id));
        break;
      }
      case "RENEWAL":
        await extendServer(p.serverId!, PAID_PERIOD_DAYS, order.userId, `order:${order.id}`);
        break;
      case "UPGRADE":
        if (!p.applied) {
          const old = await db.query.servers.findFirst({ where: eq(t.servers.id, p.serverId!), with: { plan: true } });
          await changePlan(p.serverId!, p.newPlanId!, order.userId);
          // 무료에서 유료로는 30일치를 냈으니 오늘부터 30일
          if (old?.plan.isFree) await db.update(t.servers).set({ expiresAt: new Date(Date.now() + PAID_PERIOD_DAYS * DAY) }).where(eq(t.servers.id, p.serverId!));
          await db.update(t.orders).set({ payload: { ...p, applied: true } }).where(eq(t.orders.id, order.id));
        }
        break;
      case "POOL": {
        const egg = p.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, p.eggId) }) : null;
        const pool = await createPool(order.userId, { memoryMb: Number(p.memoryMb), diskMb: Number(p.diskMb), cpuPercent: Number(p.cpuPercent) }, egg?.category);
        // 유료 서버 = 구매 1번에 서버 1개: 주문할 때 고른 종류 · 이름으로 바로 만든다 (사양 전부를 이 서버에)
        let serverId: string | undefined;
        if (p.serverName && egg) {
          try {
            if (egg) serverId = (await createPoolServer({ userId: order.userId, poolId: pool.id, name: p.serverName, category: egg.category, eggId: egg.id, presetId: p.presetId, workspaceId: p.workspaceId, memoryMb: pool.memoryMb, diskMb: pool.diskMb, cpuPercent: pool.cpuPercent })).id;
          } catch (e) {
            // 결제는 끝났으니 서버만 못 만든 것: 내 서버 화면에서 다시 만들 수 있다
            await systemLog("error", "billing", `유료 서버 자동 생성 실패 (주문 ${order.id})`, { error: e instanceof Error ? e.message : String(e) }).catch(() => {});
          }
        }
        await db.update(t.orders).set({ payload: { ...p, poolId: pool.id, serverId } }).where(eq(t.orders.id, order.id));
        break;
      }
      case "POOL_RENEWAL":
        await extendPool(p.poolId!, 30, order.userId, `order:${order.id}`);
        break;
      case "POOL_UPGRADE":
        if (!p.applied) {
          await upgradePool(p.poolId!, { memoryMb: Number(p.memoryMb) }, order.userId, `order:${order.id}`);
          await db.update(t.orders).set({ payload: { ...p, applied: true } }).where(eq(t.orders.id, order.id));
        }
        break;
      case "POINT_CHARGE":
        await changePoints(order.userId, p.points ?? 0, "charge", order.id, { dedupe: true });
        break;
      case "DOMAIN":
        if (p.renewZoneId) await (await import("./domainCare")).fulfillRenewal({ id: order.id, payload: p });
        else await fulfillDomain({ id: order.id, userId: order.userId, payload: p });
        break;
    }
  } catch (e) {
    if (e instanceof CapacityError) {
      if (order.type === "NEW_SERVER") {
        await db.insert(t.preorders).values({ userId: order.userId, orderId: order.id, planId: p.planId! }).onConflictDoNothing();
      }
      return order;
    }
    await db.update(t.orders).set({ failReason: String(e).slice(0, 500) }).where(eq(t.orders.id, order.id));
    await systemLog("error", "fulfill", `주문 이행 실패 ${order.id}`, { e: String(e) });
    throw e;
  }
  const [done] = await db.update(t.orders).set({ status: "FULFILLED", fulfilledAt: new Date() }).where(eq(t.orders.id, order.id)).returning();
  // 디스코드 DM: 결제 완료 · 서비스 생성 완료
  const sid = done?.payload.serverId;
  void import("./discord").then((m) => m.dmUser(order.userId, {
    title: sid ? "서버를 만들었어요" : "결제를 확인했어요",
    body: `${ORDER_LABEL[order.type] ?? order.type} · ${order.amountKrw.toLocaleString()}원${sid ? "\n설치가 끝나면 바로 켤 수 있어요." : ""}`,
    link: sid ? `/servers/${sid}` : `/orders/${order.id}`, linkLabel: sid ? "서버 열기" : "주문 보기", tone: "ok", kind: "pay",
  })).catch(() => undefined);
  return done!;
}

const ORDER_LABEL: Partial<Record<OrderType, string>> = { NEW_SERVER: "새 서버", RENEWAL: "서버 연장", UPGRADE: "업그레이드", POOL: "새 서버", POOL_RENEWAL: "서버 연장", POOL_UPGRADE: "업그레이드", POINT_CHARGE: "포인트 충전", DOMAIN: "도메인" };

export async function cancelOrder(orderId: string, userId: string) {
  const [o] = await db
    .update(t.orders)
    .set({ status: "CANCELLED" })
    .where(and(eq(t.orders.id, orderId), eq(t.orders.userId, userId), eq(t.orders.status, "PENDING")))
    .returning();
  if (!o) throw new Error("취소할 수 없는 주문이에요.");
  await db.update(t.preorders).set({ status: "CANCELLED" }).where(eq(t.preorders.orderId, orderId));
  return o;
}

/** 은행 입금 통지 → 입금자명+금액으로 대기 주문 매칭 */
export async function matchBankDeposit(dep: { externalId: string; depositorName: string; amountKrw: number; depositedAt: Date; raw: unknown }) {
  const [row] = await db
    .insert(t.bankDeposits)
    .values({ externalId: dep.externalId, depositorName: dep.depositorName.trim(), amountKrw: dep.amountKrw, depositedAt: dep.depositedAt, raw: dep.raw as never })
    .onConflictDoNothing()
    .returning();
  if (!row) return { matched: false, reason: "duplicate" as const };
  const normalized = dep.depositorName.replace(/\s/g, "");
  const candidates = await db
    .select()
    .from(t.orders)
    .where(and(eq(t.orders.status, "PENDING"), eq(t.orders.method, "BANK_TRANSFER"), eq(t.orders.amountKrw, dep.amountKrw)));
  const matches = candidates.filter((o) => (o.depositorName ?? "").replace(/\s/g, "") === normalized);
  if (matches.length !== 1) {
    await notify("payment", "입금 수동 확인 필요", `${dep.depositorName} / ${dep.amountKrw.toLocaleString()}원 — 일치 주문 ${matches.length}건`);
    return { matched: false, reason: matches.length === 0 ? ("no_match" as const) : ("ambiguous" as const) };
  }
  const order = matches[0]!;
  await db.update(t.bankDeposits).set({ orderId: order.id }).where(eq(t.bankDeposits.id, row.id));
  await markPaid(order.id, "bank");
  return { matched: true, orderId: order.id };
}
