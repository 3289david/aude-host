"use client";
import { useEffect, useRef, useState } from "react";
import { api, krw } from "@/lib/api";
import { Card } from "@/components/ui";

export type CardInfo = { clientKey: string | null; customerKey: string; orderName: string; email: string; name: string };
type Toss = (key: string) => { payment: (o: { customerKey: string }) => { requestPayment: (o: Record<string, unknown>) => Promise<void> } };

function loadSdk(): Promise<Toss> {
  const w = window as unknown as { TossPayments?: Toss };
  if (w.TossPayments) return Promise.resolve(w.TossPayments);
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://js.tosspayments.com/v2/standard";
    s.onload = () => (w.TossPayments ? res(w.TossPayments) : rej(new Error("결제창을 불러오지 못했어요.")));
    s.onerror = () => rej(new Error("결제창을 불러오지 못했어요."));
    document.head.appendChild(s);
  });
}

/** 카드 결제: 결제창을 열고, 돌아오면 승인한다 */
export function CardPay({ orderId, amount, card, done }: { orderId: string; amount: number; card: CardInfo; done: () => void }) {
  const [msg, setMsg] = useState<{ tone: "bad" | "muted"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const once = useRef(false);

  // 결제창에서 돌아왔을 때 (?paymentKey=...&amount=... 또는 ?code=...&message=...)
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const q = new URLSearchParams(location.search);
    const clean = () => history.replaceState(null, "", location.pathname);
    const key = q.get("paymentKey");
    if (key && q.get("orderId") === orderId) {
      setBusy(true);
      setMsg({ tone: "muted", text: "결제를 확인하고 있어요." });
      api(`/api/orders/${orderId}/card`, { body: { paymentKey: key, amount: Number(q.get("amount")) } })
        .then(() => { setMsg(null); done(); })
        .catch((e: Error) => setMsg({ tone: "bad", text: e.message }))
        .finally(() => { setBusy(false); clean(); });
    } else if (q.get("code")) {
      setMsg({ tone: q.get("code") === "PAY_PROCESS_CANCELED" ? "muted" : "bad", text: q.get("code") === "PAY_PROCESS_CANCELED" ? "결제를 취소했어요. 다시 하려면 아래 버튼을 눌러 주세요." : q.get("message") || "결제하지 못했어요." });
      clean();
    }
  }, [orderId, done]);

  const pay = async () => {
    if (!card.clientKey) return;
    setBusy(true);
    setMsg(null);
    try {
      const Toss = await loadSdk();
      const here = `${location.origin}${location.pathname}`;
      await Toss(card.clientKey).payment({ customerKey: card.customerKey }).requestPayment({
        method: "CARD",
        amount: { currency: "KRW", value: amount },
        orderId,
        orderName: card.orderName,
        customerEmail: card.email,
        customerName: card.name,
        successUrl: here,
        failUrl: here,
        card: { useEscrow: false, flowMode: "DEFAULT", useCardPoint: false, useAppCardOnly: false },
      });
    } catch (e) {
      setMsg({ tone: "bad", text: (e as Error).message || "결제창을 열지 못했어요." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="카드 결제">
      <button onClick={pay} disabled={busy || !card.clientKey} className="w-full rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white disabled:opacity-50 sm:w-auto">{busy ? "잠시만요" : `${krw(amount)} 카드로 결제하기`}</button>
      <p className="mt-3 text-xs text-muted">신용카드, 체크카드, 간편결제(카카오페이 · 네이버페이 · 토스페이)를 쓸 수 있어요.</p>
      {msg && <p className={`mt-3 text-sm ${msg.tone === "bad" ? "text-bad" : "text-muted"}`}>{msg.text}</p>}
    </Card>
  );
}
