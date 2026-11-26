import { createHmac } from "node:crypto";
import { db, t, eq } from "@aude/db";
import { env } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { markPaid } from "@aude/core/billing";
import { notify } from "@aude/core/discord";
import { route, HttpError } from "@/lib/http";

/**
 * 그로블 웹훅 (https://www.groble.im/help/guides/webhook)
 *  - 서명: HEX(HMAC-SHA256(secret, "{X-Groble-Timestamp}.{원본 body}")), 시크릿 교체 후 24시간은 X-Groble-Signature-Previous 도 유효
 *  - timestamp 는 현재 시각 기준 ±5분
 *  - 주문 연결: 결제창 주소에 ?ref=<주문ID> 를 붙이면 data.object.sellerReference 로 돌아온다
 *  - 환불 이벤트에는 sellerReference 가 없으므로 완료 시점에 merchantUid 를 orders.grobleOrderId 에 저장해 연결한다
 *  - 서명 검증 → 저장 → 2xx 순서. markPaid 는 멱등이라 재전송(Idempotency-Key 동일)에도 안전하다.
 */
type Obj = {
  merchantUid?: string;
  sellerReference?: string;
  pricing?: { finalAmount?: number };
  refund?: { amount?: number; partialRefund?: boolean; reason?: string };
};
type Evt = { id?: string; type?: string; occurredAt?: string; data?: { object?: Obj } };

function sign(secret: string, ts: string, raw: string) {
  return createHmac("sha256", secret).update(`${ts}.`).update(raw).digest("hex");
}

export const POST = route(async (req) => {
  const raw = Buffer.from(await req.arrayBuffer()).toString("utf8");
  const ts = req.headers.get("x-groble-timestamp") ?? "";
  const given = [req.headers.get("x-groble-signature"), req.headers.get("x-groble-signature-previous")].filter((v): v is string => !!v).map((v) => v.replace(/^sha256=/, ""));
  const expected = sign(env("GROBLE_WEBHOOK_SECRET"), ts, raw);
  if (!/^\d+$/.test(ts) || !given.some((g) => safeEqual(g, expected))) throw new HttpError(401, "bad signature");
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new HttpError(401, "stale timestamp");

  const evt = JSON.parse(raw) as Evt;
  const o = evt.data?.object ?? {};

  if (evt.type === "payment.completed") {
    const ref = o.sellerReference ?? "";
    const order = ref ? await db.query.orders.findFirst({ where: eq(t.orders.id, ref) }) : undefined;
    if (!order) {
      await notify("payment", "그로블 결제: 주문 매칭 실패", raw.slice(0, 1500));
      return { matched: false };
    }
    const amount = Number(o.pricing?.finalAmount);
    if (order.amountKrw !== amount) {
      await notify("payment", "그로블 결제 금액 불일치", `주문 ${order.id}: ${order.amountKrw} / 수신 ${amount}`);
      return { matched: false, reason: "amount" };
    }
    await db.update(t.orders).set({ grobleOrderId: o.merchantUid ?? order.id }).where(eq(t.orders.id, order.id));
    await markPaid(order.id, "groble");
    return { matched: true };
  }

  if (evt.type === "payment.refunded" || evt.type === "payment.cancel_requested") {
    const order = o.merchantUid ? await db.query.orders.findFirst({ where: eq(t.orders.grobleOrderId, o.merchantUid) }) : undefined;
    await notify("payment", evt.type === "payment.refunded" ? "그로블 환불 완료" : "그로블 취소 요청", `주문 ${order?.id ?? "(매칭 실패)"} / merchantUid ${o.merchantUid ?? "-"} / 환불 ${o.refund?.amount ?? "-"}원\n자동으로 서버를 회수하지 않습니다. 관리자 화면에서 확인하세요.`);
    return { noted: true };
  }

  return { ignored: evt.type ?? "" };
});
