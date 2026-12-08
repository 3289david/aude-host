"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Modal, useAction, cx, toast } from "@/components/ui";

type Info = { purpose?: "INCOME" | "EXPENSE"; identity?: string; bizNo?: string; company?: string; ceo?: string; address?: string; bizType?: string; bizItem?: string; email?: string };
export type Docs = {
  no: string; canTax: boolean; reason: string | null;
  tax: { kind: "CASH_RECEIPT" | "TAX_INVOICE"; status: "REQUESTED" | "ISSUED" | "REJECTED"; approvalNo: string | null; note: string | null; issuedAt: string | null; info: Info } | null;
  lastInvoice: Info | null;
};

const KIND = { CASH_RECEIPT: "현금영수증", TAX_INVOICE: "세금계산서" } as const;
const field = "w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 outline-none transition placeholder:text-white/25 focus:border-accent";

/** 주문 화면의 증빙: 거래명세서(보기 · 메일) + 현금영수증 / 세금계산서 신청 · 상태 */
export function OrderDocs({ orderId, email, docs, reload }: { orderId: string; email: string | null; docs: Docs; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [open, setOpen] = useState<null | "CASH_RECEIPT" | "TAX_INVOICE">(null);
  const tax = docs.tax;
  const canRequest = docs.canTax && (!tax || tax.status === "REJECTED");

  return (
    <section className="rounded-3xl border border-line bg-white/[0.03] p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">결제 증빙</h2>
        <span className="font-mono text-xs text-muted">{docs.no}</span>
      </div>

      {/* 거래명세서 */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/[0.03] px-4 py-3.5">
        <div><div className="font-semibold">거래명세서</div><div className="text-xs text-muted">결제가 끝나면 메일로 보내 드려요</div></div>
        <div className="flex gap-2">
          <a href={`/orders/${orderId}/statement`} target="_blank" rel="noreferrer" className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-muted transition hover:text-white">보기 · 인쇄</a>
          <button disabled={busy === "mail"} onClick={() => run("mail", async () => { const r = await api<{ to: string }>(`/api/orders/${orderId}/statement`, { method: "POST" }); toast.ok(`${r.to} 로 보냈어요.`); })} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "mail" ? "보내는 중…" : "메일로 받기"}</button>
        </div>
      </div>

      {/* 현금영수증 · 세금계산서 */}
      {tax && (
        <div className={cx("mt-3 rounded-2xl px-4 py-3.5", tax.status === "ISSUED" ? "bg-ok/10" : tax.status === "REJECTED" ? "bg-bad/10" : "bg-accent/10")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{KIND[tax.kind]}</span>
            <span className={cx("rounded-full px-3 py-1 text-xs font-bold", tax.status === "ISSUED" ? "bg-ok/20 text-ok" : tax.status === "REJECTED" ? "bg-bad/20 text-bad" : "bg-accent/20 text-accent")}>
              {tax.status === "ISSUED" ? "발행 완료" : tax.status === "REJECTED" ? "다시 확인 필요" : "발행 준비 중"}
            </span>
          </div>
          <div className="mt-1.5 text-sm text-muted">
            {tax.status === "ISSUED" && <>승인번호 <b className="font-mono text-white">{tax.approvalNo}</b>{tax.issuedAt && <> · {dt(tax.issuedAt)}</>}</>}
            {tax.status === "REQUESTED" && "보통 1영업일 안에 발행하고 메일로 알려 드려요."}
            {tax.status === "REJECTED" && <>이유: {tax.note} · 정보를 고쳐 다시 신청해 주세요.</>}
          </div>
        </div>
      )}

      {canRequest ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => setOpen("CASH_RECEIPT")} className="rounded-2xl border border-line px-4 py-3.5 text-left transition hover:border-accent/60"><div className="font-semibold">현금영수증</div><div className="text-xs text-muted">소득공제 · 지출증빙</div></button>
          <button onClick={() => setOpen("TAX_INVOICE")} className="rounded-2xl border border-line px-4 py-3.5 text-left transition hover:border-accent/60"><div className="font-semibold">세금계산서</div><div className="text-xs text-muted">사업자 · 다음 달 10일까지</div></button>
        </div>
      ) : !tax && docs.reason ? <p className="mt-3 text-sm text-muted">{docs.reason}</p> : null}

      <Modal open={open !== null} onClose={() => setOpen(null)} title={open ? `${KIND[open]} 신청` : ""}>
        {open === "CASH_RECEIPT" && <CashForm orderId={orderId} done={async () => { setOpen(null); await reload(); }} />}
        {open === "TAX_INVOICE" && <InvoiceForm orderId={orderId} email={email} last={docs.lastInvoice} done={async () => { setOpen(null); await reload(); }} />}
      </Modal>
    </section>
  );
}

function CashForm({ orderId, done }: { orderId: string; done: () => Promise<void> }) {
  const [purpose, setPurpose] = useState<"INCOME" | "EXPENSE">("INCOME");
  const [id, setId] = useState("");
  const { busy, run } = useAction();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 rounded-full border border-line bg-white/[0.03] p-1 text-sm">
        {([["INCOME", "개인 (소득공제)"], ["EXPENSE", "사업자 (지출증빙)"]] as const).map(([v, l]) => (
          <button key={v} onClick={() => { setPurpose(v); setId(""); }} className={cx("rounded-full py-2 font-semibold transition", purpose === v ? "bg-white text-[#05060a]" : "text-muted")}>{l}</button>
        ))}
      </div>
      <input value={id} onChange={(e) => setId(e.target.value)} inputMode="numeric" placeholder={purpose === "INCOME" ? "휴대폰 번호 (예: 010-1234-5678)" : "사업자등록번호 (예: 123-45-67890)"} className={field} />
      <button disabled={busy === "s" || !id} onClick={() => run("s", async () => { await api(`/api/orders/${orderId}/tax-doc`, { body: { kind: "CASH_RECEIPT", purpose, identity: id } }); await done(); }, "신청했어요. 발행되면 메일로 알려 드려요.")} className="w-full rounded-full bg-white py-3 font-bold text-[#05060a] disabled:opacity-40">신청하기</button>
    </div>
  );
}

function InvoiceForm({ orderId, email, last, done }: { orderId: string; email: string | null; last: Info | null; done: () => Promise<void> }) {
  const [f, setF] = useState({ bizNo: last?.bizNo ?? "", company: last?.company ?? "", ceo: last?.ceo ?? "", address: last?.address ?? "", bizType: last?.bizType ?? "", bizItem: last?.bizItem ?? "", email: last?.email ?? email ?? "" });
  const { busy, run } = useAction();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const ok = f.bizNo && f.company && f.ceo && f.email;
  return (
    <div className="space-y-3">
      {last && <p className="rounded-2xl bg-accent/10 px-4 py-2.5 text-sm text-muted">지난번 정보를 채워 두었어요.</p>}
      <input value={f.bizNo} onChange={set("bizNo")} inputMode="numeric" placeholder="사업자등록번호" className={field} />
      <div className="grid gap-3 sm:grid-cols-2">
        <input value={f.company} onChange={set("company")} placeholder="상호 (회사 이름)" className={field} />
        <input value={f.ceo} onChange={set("ceo")} placeholder="대표자 이름" className={field} />
      </div>
      <input value={f.address} onChange={set("address")} placeholder="사업장 주소 (선택)" className={field} />
      <div className="grid gap-3 sm:grid-cols-2">
        <input value={f.bizType} onChange={set("bizType")} placeholder="업태 (선택)" className={field} />
        <input value={f.bizItem} onChange={set("bizItem")} placeholder="종목 (선택)" className={field} />
      </div>
      <input value={f.email} onChange={set("email")} type="email" placeholder="세금계산서 받을 이메일" className={field} />
      <button disabled={busy === "s" || !ok} onClick={() => run("s", async () => { await api(`/api/orders/${orderId}/tax-doc`, { body: { kind: "TAX_INVOICE", ...f } }); await done(); }, "신청했어요. 발행되면 메일로 알려 드려요.")} className="w-full rounded-full bg-white py-3 font-bold text-[#05060a] disabled:opacity-40">신청하기</button>
    </div>
  );
}
