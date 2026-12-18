"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { api, krw, dt } from "@/lib/api";
import { Button, Card, Loading, StatusBadge, useApi, useAction, Copy, cx } from "@/components/ui";
import { OrderDocs, type Docs } from "./OrderDocs";
import { CardPay, type CardInfo } from "./CardPay";

type Crypto = { asset: string; address: string; amountCrypto: string; status: string; expiresAt: string; txHash: string | null };
type Order = { id: string; type: string; status: string; method: string; amountKrw: number; discountKrw: number; depositorName: string | null; createdAt: string; expiresAt: string; payload: { renewZoneId?: string; serverId?: string; discountLabel?: string }; banks: { bankName: string; accountNo: string; holder: string }[]; crypto: Crypto | null; preorder: { status: string } | null; grobleUrl: string | null; card: CardInfo | null; failReason: string | null; docs: Docs | null };
type Rate = { asset: string; label: string; krw: number };

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  PENDING: { label: "결제를 기다리고 있어요", cls: "bg-warn/15 text-warn", dot: "bg-warn" },
  PAID: { label: "결제 확인 · 준비 중", cls: "bg-accent/15 text-accent", dot: "bg-accent" },
  FULFILLED: { label: "완료됐어요", cls: "bg-ok/15 text-ok", dot: "bg-ok" },
  CANCELLED: { label: "취소된 주문", cls: "bg-white/10 text-muted", dot: "bg-muted" },
  EXPIRED: { label: "결제 기한이 지났어요", cls: "bg-white/10 text-muted", dot: "bg-muted" },
  FAILED: { label: "처리하지 못했어요", cls: "bg-bad/15 text-bad", dot: "bg-bad" },
};

export function OrderView({ id }: { id: string }) {
  const o = useApi<Order>(`/api/orders/${id}`);
  const o0 = o.data;
  const rates = useApi<Rate[]>(o0?.method === "CRYPTO" && o0.status === "PENDING" ? "/api/crypto/rates" : null, [o0?.method, o0?.status]);
  const me = useApi<{ email: string }>("/api/me");
  const { busy, run } = useAction();
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(() => { if (o.data && ["PENDING", "PAID"].includes(o.data.status)) void o.reload(); }, 10_000);
    return () => clearInterval(t);
  }, [o]);
  useEffect(() => { if (o.data?.crypto) void QRCode.toDataURL(o.data.crypto.address).then(setQr); }, [o.data?.crypto]);
  if (!o.data) return <Loading error={o.error} />;
  const d = o.data;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-3xl border border-line bg-white/[0.03] p-8 text-center">
        <span className={cx("inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold", STATUS[d.status]?.cls ?? "bg-white/10 text-muted")}>
          <i className={cx("h-2 w-2 rounded-full", STATUS[d.status]?.dot ?? "bg-muted", d.status === "PENDING" && "animate-pulse")} />{STATUS[d.status]?.label ?? d.status}
        </span>
        <div className="mt-5 text-5xl font-extrabold tracking-tight">{krw(d.amountKrw)}</div>
        {d.discountKrw ? <div className="mt-1 text-sm text-ok">{d.payload?.discountLabel ?? "할인"} -{krw(d.discountKrw)}</div> : null}
        <div className="mt-3 text-sm text-muted">{d.status === "PENDING" ? `${dt(d.expiresAt)} 까지 결제해 주세요` : dt(d.createdAt)}</div>
      </div>

      {d.status === "FULFILLED" && <div className="text-center"><Link href={d.type === "DOMAIN" ? (d.payload.renewZoneId ? `/domains/${d.payload.renewZoneId}?tab=care` : "/domains") : d.payload.serverId ? `/servers/${d.payload.serverId}` : "/servers"} className="inline-block rounded-full bg-white px-7 py-3 text-sm font-bold text-[#05060a]">{d.type === "DOMAIN" ? "내 도메인으로 이동" : d.payload.serverId ? "서버로 이동" : "내 서버로 이동"}</Link></div>}
      {d.status === "PAID" && <Card><p className="text-sm">{d.preorder?.status === "WAITING" ? "결제가 확인되었어요. 현재 노드 수용량이 부족해 선주문 대기 중이며, 자리가 생기면 자동으로 서버가 만들어져요." : d.failReason ? `처리 중 오류가 발생했어요. 고객센터에 문의하세요. (${d.failReason})` : "결제가 확인되어 처리 중이에요."}</p></Card>}

      {d.docs && <OrderDocs orderId={d.id} email={me.data?.email ?? null} docs={d.docs} reload={o.reload} />}

      {d.status === "PENDING" && d.method === "BANK_TRANSFER" && (
        <Card title="무통장 입금 안내">
          {d.banks.length === 0 ? <p className="text-sm text-muted">등록된 입금 계좌가 없어요. 고객센터에 문의하세요.</p> : d.banks.map((b) => (
            <div key={b.accountNo} className="mb-3 rounded-lg bg-panel2 p-3 text-sm"><b>{b.bankName}</b> {b.accountNo} <Copy text={b.accountNo} /><div className="text-muted">예금주 {b.holder}</div></div>
          ))}
          <p className="text-sm">입금자명 <b>{d.depositorName}</b> 으로 <b>{krw(d.amountKrw)}</b> 을 정확히 입금하세요. 입금이 확인되면 자동으로 처리돼요.</p>
        </Card>
      )}

      {d.status === "PENDING" && d.method === "GROBLE" && (
        <Card title="카드 결제">{d.grobleUrl ? <a href={d.grobleUrl} target="_blank" rel="noreferrer" className="inline-block rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">카드로 결제하기</a> : <p className="text-sm text-muted">카드 결제 링크가 설정되지 않았어요. 고객센터에 문의하세요.</p>}</Card>
      )}

      {d.status === "PENDING" && d.method === "CARD" && d.card && <CardPay orderId={d.id} amount={d.amountKrw} card={d.card} done={() => void o.reload()} />}

      {d.status === "PENDING" && d.method === "CRYPTO" && (
        <Card title="가상화폐 결제">
          <div className="grid gap-2 sm:grid-cols-3">
            {(rates.data ?? []).map((r) => (
              <button key={r.asset} disabled={busy === r.asset} onClick={() => run(r.asset, async () => { await api(`/api/orders/${id}/crypto`, { body: { asset: r.asset } }); await o.reload(); })} className={cx("rounded-lg border p-3 text-left text-sm", d.crypto?.asset === r.asset ? "border-brand bg-brand/10" : "border-line hover:bg-panel2")}>
                <b>{r.label}</b><div className="text-xs text-muted">1 = {Math.round(r.krw).toLocaleString()}원</div>
              </button>
            ))}
          </div>
          {rates.error && <p className="mt-2 text-sm text-bad">{rates.error}</p>}
          {d.crypto && (
            <div className="mt-4 flex flex-col gap-4 rounded-lg bg-panel2 p-4 sm:flex-row">
              {qr && <img loading="lazy" decoding="async" src={qr} alt="주소 QR" className="h-36 w-36 rounded bg-white p-1" />}
              <div className="space-y-2 text-sm">
                <div>보낼 금액: <b className="font-mono">{d.crypto.amountCrypto}</b> <Copy text={d.crypto.amountCrypto} /></div>
                <div className="break-all">주소: <span className="font-mono">{d.crypto.address}</span> <Copy text={d.crypto.address} /></div>
                <div className="text-muted">상태 <StatusBadge s={d.crypto.status} /> · 기한 {dt(d.crypto.expiresAt)}</div>
                <p className="text-xs text-warn">금액을 소수점까지 정확히 보내야 자동 확인돼요. 수수료는 보내는 쪽에서 부담하세요.</p>
              </div>
            </div>
          )}
        </Card>
      )}

      {d.status === "PENDING" && <Button variant="ghost" loading={busy === "cancel"} onClick={() => run("cancel", async () => { await api(`/api/orders/${id}`, { method: "DELETE" }); await o.reload(); }, "주문을 취소했어요.")}>주문 취소</Button>}
    </div>
  );
}
