// 카드 결제 (토스페이먼츠 결제창 v2)
//  1) 주문 화면에서 결제창을 연다 (clientKey, orderId = 주문 ID, 금액)
//  2) 결제가 끝나면 successUrl 로 paymentKey · orderId · amount 가 돌아온다
//  3) 서버에서 금액을 다시 확인하고 승인 API 를 부른다 → 승인되면 markPaid
// 키: TOSS_CLIENT_KEY, TOSS_SECRET_KEY (테스트 키는 test_ck_ · test_sk_ 로 시작)
import { db, t, eq } from "@aude/db";
import { markPaid, upgradeStale } from "./billing";
import { notify } from "./discord";
import { systemLog } from "./activity";

export function cardReady(): boolean {
  return !!(process.env.TOSS_CLIENT_KEY?.trim() && process.env.TOSS_SECRET_KEY?.trim());
}

export function cardClientKey(): string | null {
  return process.env.TOSS_CLIENT_KEY?.trim() || null;
}

const ORDER_NAME: Record<string, string> = {
  NEW_SERVER: "서버", RENEWAL: "서버 기간 연장", UPGRADE: "서버 사양 올리기", AI_CREDIT: "AI 크레딧", POINT_CHARGE: "포인트 충전",
  POOL: "사양 묶음", POOL_RENEWAL: "사양 묶음 연장", POOL_UPGRADE: "사양 묶음 올리기", DOMAIN: "도메인",
};
export const cardOrderName = (type: string) => `Audest ${ORDER_NAME[type] ?? "결제"}`;

type TossOk = { paymentKey: string; orderId: string; status: string; totalAmount: number; method?: string };
type TossErr = { code: string; message: string };

function auth() {
  return `Basic ${Buffer.from(`${process.env.TOSS_SECRET_KEY?.trim()}:`).toString("base64")}`;
}

/** 결제창에서 돌아온 결제를 승인한다. 이미 승인된 주문이면 그대로 돌려준다 */
export async function confirmCard(input: { userId: string; orderId: string; paymentKey: string; amount: number }) {
  if (!cardReady()) throw new Error("카드 결제가 아직 준비되지 않았어요.");
  const order = await db.query.orders.findFirst({ where: eq(t.orders.id, input.orderId) });
  if (!order || order.userId !== input.userId) throw new Error("주문을 찾을 수 없어요.");
  if (order.method !== "CARD") throw new Error("카드 결제 주문이 아니에요.");
  if (order.status !== "PENDING" && order.status !== "EXPIRED") return order;
  // 주문한 뒤 기간 · 크기가 바뀌어 가격이 달라졌으면 돈을 받기 전에 멈춘다
  if (await upgradeStale(order)) {
    await db.update(t.orders).set({ status: "CANCELLED" }).where(eq(t.orders.id, order.id));
    throw new Error("주문한 뒤 서버의 기간이나 크기가 바뀌었어요. 돈은 나가지 않았으니 다시 주문해 주세요.");
  }
  // 결제창에서 넘어온 금액은 바꿀 수 있으니 주문 금액과 꼭 맞춰 본다
  if (order.amountKrw !== input.amount) {
    await notify("payment", "카드 결제 금액이 달라요", `주문 ${order.id}: ${order.amountKrw} / 받은 값 ${input.amount}`);
    throw new Error("결제 금액이 주문과 달라요. 다시 시도해 주세요.");
  }
  const res = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
    method: "POST",
    headers: { Authorization: auth(), "Content-Type": "application/json", "Idempotency-Key": `confirm-${order.id}` },
    body: JSON.stringify({ paymentKey: input.paymentKey, orderId: order.id, amount: order.amountKrw }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json()) as TossOk & TossErr;
  if (!res.ok) {
    // 이미 승인된 결제를 다시 부르면 이 코드가 온다 (새로고침 등)
    if (data.code !== "ALREADY_PROCESSED_PAYMENT") {
      await systemLog("warn", "card", "카드 승인 실패", { orderId: order.id, code: data.code, message: data.message });
      throw new Error(data.message || "카드 결제를 승인하지 못했어요.");
    }
  } else if (data.status !== "DONE" || data.totalAmount !== order.amountKrw || data.orderId !== order.id) {
    await notify("payment", "카드 결제 확인 필요", `주문 ${order.id}: 상태 ${data.status}, 금액 ${data.totalAmount}`);
    throw new Error("결제가 끝나지 않았어요. 잠시 뒤에 다시 확인해 주세요.");
  }
  await db.update(t.orders).set({ cardPaymentKey: input.paymentKey }).where(eq(t.orders.id, order.id));
  return markPaid(order.id, "card");
}

/** 환불 (관리자). amount 를 비우면 전액 */
export async function cancelCard(orderId: string, reason: string, amount?: number) {
  const order = await db.query.orders.findFirst({ where: eq(t.orders.id, orderId) });
  if (!order?.cardPaymentKey) throw new Error("카드 결제 주문이 아니에요.");
  const res = await fetch(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(order.cardPaymentKey)}/cancel`, {
    method: "POST",
    headers: { Authorization: auth(), "Content-Type": "application/json", "Idempotency-Key": `cancel-${order.id}-${amount ?? "all"}` },
    body: JSON.stringify({ cancelReason: reason.slice(0, 200), ...(amount ? { cancelAmount: amount } : {}) }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json()) as TossErr & { status?: string };
  if (!res.ok) throw new Error(data.message || "환불하지 못했어요.");
  await notify("payment", "카드 환불", `주문 ${order.id} / ${amount ?? order.amountKrw}원 / ${reason}`);
  return data.status;
}
