"use client";
import { navTo } from "@/components/TopLoader";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, dt, krw } from "@/lib/api";
import { Loading, useApi, cx, toast } from "@/components/ui";

type P = { points: number; logs: { id: string; delta: number; reason: string; createdAt: string }[] };
type Tab = "charge" | "history";

export function Points() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<Tab>(sp.get("tab") === "overview" || sp.get("tab") === "history" ? "history" : "charge");
  const p = useApi<P>("/api/points");
  if (!p.data) return <Loading error={p.error} />;
  const d = p.data;
  return (
    <div className="space-y-8">
      {/* 한 줄: 보유 포인트 · 충전/내역 */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-sm text-muted">보유 포인트</div>
          <div className="mt-1 text-5xl font-extrabold tracking-tight tabular-nums">{d.points.toLocaleString()}<span className="ml-2 text-2xl text-accent">P</span></div>
        </div>
        <div className="flex rounded-full border border-line bg-white/[0.03] p-1 text-sm">
          {([["charge", "충전"], ["history", "내역"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={cx("rounded-full px-5 py-2 font-semibold transition", tab === id ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{label}</button>
          ))}
        </div>
      </div>
      <div key={tab} className="tab-in-r">
        {tab === "charge" ? <Charge /> : <History logs={d.logs} />}
      </div>
    </div>
  );
}

const REASON: Record<string, string> = { charge: "충전", refund: "환불", "order.points": "결제", AI_USAGE: "AI", STORAGE: "저장소" };

function History({ logs }: { logs: P["logs"] }) {
  if (!logs.length) return <div className="rounded-3xl border border-line py-20 text-center text-muted">아직 내역이 없어요.</div>;
  return (
    <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
      {logs.map((l) => (
        <div key={l.id} className="flex items-center justify-between gap-4 px-5 py-4">
          <div><div className="font-semibold">{REASON[l.reason] ?? l.reason}</div><div className="mt-0.5 text-xs text-muted">{dt(l.createdAt)}</div></div>
          <div className={cx("text-lg font-bold tabular-nums", l.delta > 0 ? "text-ok" : "text-white/70")}>{l.delta > 0 ? "+" : ""}{l.delta.toLocaleString()} P</div>
        </div>
      ))}
    </div>
  );
}

const AMOUNTS = [5000, 10000, 30000, 50000, 100000];
type Method = "BANK_TRANSFER" | "GROBLE" | "CRYPTO";
const METHODS: { id: Method; title: string; desc: string }[] = [
  { id: "GROBLE", title: "카드", desc: "바로 충전" },
  { id: "BANK_TRANSFER", title: "무통장 입금", desc: "입금자명으로 자동 확인" },
  { id: "CRYPTO", title: "가상화폐", desc: "USDT · BTC" },
];

/** 금액 → 결제 방법 → 충전하기 */
function Charge() {
  const router = useRouter();
  const [amount, setAmount] = useState(10000);
  const [custom, setCustom] = useState("");
  const [method, setMethod] = useState<Method>("GROBLE");
  const [depositor, setDepositor] = useState("");
  const [coupon, setCoupon] = useState("");
  const [showCoupon, setShowCoupon] = useState(false);
  const [busy, setBusy] = useState(false);
  const value = custom ? Number(custom) : amount;
  const ok = value >= 1000 && (method !== "BANK_TRANSFER" || !!depositor.trim());

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/orders", { body: { type: "POINT_CHARGE", method, payload: { points: value }, couponCode: coupon || undefined, depositorName: method === "BANK_TRANSFER" ? depositor : undefined } });
      navTo(router, `/orders/${r.id}`);
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };

  const pill = (on: boolean) => cx("rounded-2xl border p-4 text-left transition", on ? "border-accent bg-accent/10 ring-2 ring-accent/40" : "border-line hover:border-white/30");
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_340px]">
      <div className="space-y-8">
        <section>
          <h2 className="mb-3 text-lg font-bold">얼마나 충전할까요?</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AMOUNTS.map((v) => (
              <button key={v} onClick={() => { setAmount(v); setCustom(""); }} className={pill(!custom && amount === v)}>
                <div className="whitespace-nowrap text-lg font-extrabold tabular-nums sm:text-xl">{v.toLocaleString()}<span className="ml-0.5 text-sm text-muted">P</span></div>
              </button>
            ))}
            <label className={cx(pill(!!custom), "cursor-text")}>
              <input inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))} placeholder="직접 입력" className="w-full bg-transparent text-xl font-extrabold outline-none placeholder:text-white/30" />
            </label>
          </div>
          {custom && value < 1000 && <p className="mt-2 text-sm text-warn">1,000P 이상부터 충전할 수 있어요.</p>}
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold">어떻게 낼까요?</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {METHODS.map((m) => (
              <button key={m.id} onClick={() => setMethod(m.id)} className={pill(method === m.id)}>
                <div className="font-bold">{m.title}</div><div className="mt-0.5 text-xs text-muted">{m.desc}</div>
              </button>
            ))}
          </div>
          {method === "BANK_TRANSFER" && (
            <input value={depositor} onChange={(e) => setDepositor(e.target.value)} placeholder="입금자명 (실제 입금할 이름)"
              className="mt-3 w-full max-w-sm rounded-2xl border border-line bg-white/[0.03] px-4 py-3 outline-none focus:border-accent" />
          )}
        </section>
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-3xl border border-line bg-white/[0.03] p-6">
          <div className="text-sm text-muted">결제 금액</div>
          <div className="mt-1 text-4xl font-extrabold tabular-nums">{krw(value || 0)}</div>
          <div className="mt-2 text-sm text-muted">{(value || 0).toLocaleString()} P 충전 · {METHODS.find((m) => m.id === method)!.title}</div>
          {showCoupon
            ? <input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="쿠폰 코드" autoFocus className="mt-5 w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-2.5 text-sm outline-none focus:border-accent" />
            : <button onClick={() => setShowCoupon(true)} className="mt-5 text-sm text-muted underline-offset-4 hover:text-white hover:underline">쿠폰이 있어요</button>}
          <button onClick={() => void submit()} disabled={!ok || busy} className="mt-5 w-full rounded-full bg-white py-3.5 text-base font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{busy ? "잠시만요…" : "충전하기"}</button>
          <p className="mt-3 text-center text-xs text-muted">1P = 1원 · 결제가 확인되면 바로 들어와요</p>
        </div>
      </div>
    </div>
  );
}
