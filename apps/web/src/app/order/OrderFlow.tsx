"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, krw, mb } from "@/lib/api";
import { Input, Loading, useApi, cx, toast } from "@/components/ui";

type Mode = "free" | "pool";
type Method = "GROBLE" | "POINTS" | "BANK_TRANSFER" | "CRYPTO";
type Line = { category: string; title: string; tagline: string };
type Plan = { id: string; category: string; memoryMb: number; diskMb: number; cpuPercent: number; isFree: boolean };
type Egg = { id: string; name: string; category: string };
type Prices = { prices: { ramPerGbKrw: number; cpuPer100Krw: number } };
type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };

/** RAM 은 4GB 부터 4GB 씩. CPU 는 RAM 1GB 당 50% */
const PRESETS: (Spec & { name: string; best?: boolean })[] = [4, 8, 12, 16, 20, 24, 28, 32].map((gb) => ({
  name: `${gb}GB`, memoryMb: gb * 1024, diskMb: 20480, cpuPercent: gb * 50, best: gb === 4,
}));
const METHODS: [Method, string][] = [["GROBLE", "카드"], ["POINTS", "포인트"], ["BANK_TRANSFER", "무통장"], ["CRYPTO", "가상화폐"]];
/** 새로 만들 때 안 보여 주는 종류 */
const HIDDEN = ["LAVALINK", "VOICE"];
const priceOf = (s: Spec, p?: Prices["prices"]) => (p ? Math.max(10, Math.ceil(((s.memoryMb / 1024) * p.ramPerGbKrw + (s.cpuPercent / 100) * p.cpuPer100Krw) / 10) * 10) : 0);

/** 오른쪽 요약 한 줄 */
const Row = ({ k, v, sub }: { k: string; v: ReactNode; sub?: string }) => (
  <div className="flex items-baseline justify-between gap-3 py-2.5"><dt className="text-sm text-muted">{k}</dt><dd className="text-right text-sm font-bold">{v}{sub && <span className="block text-[11px] font-normal text-muted">{sub}</span>}</dd></div>
);

export function OrderFlow() {
  const sp = useSearchParams();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(sp.get("mode") === "free" || sp.get("line") ? "free" : "pool");

  // 사양 구매
  const prices = useApi<Prices>("/api/pools/prices");
  const me = useApi<{ points: number }>("/api/me");
  const pools = useApi<{ id: string; memoryMb: number; cpuPercent: number; expiresAt: string; isOwner: boolean }[]>("/api/pools");
  const [another, setAnother] = useState(false);
  const [pick, setPick] = useState(0);
  const [method, setMethod] = useState<Method>("GROBLE");
  const [depositor, setDepositor] = useState("");
  // 무료 서버
  const catalog = useApi<Line[]>("/api/catalog");
  const plans = useApi<Plan[]>("/api/plans");
  const eggs = useApi<Egg[]>("/api/eggs");
  const [line, setLine] = useState(sp.get("line") ?? "MINECRAFT");
  const [eggId, setEggId] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const freePlan = useMemo(() => (plans.data ?? []).find((p) => p.category === line && p.isFree), [plans.data, line]);
  const freeLines = useMemo(() => (catalog.data ?? []).filter((l) => !HIDDEN.includes(l.category) && (plans.data ?? []).some((p) => p.category === l.category && p.isFree)), [catalog.data, plans.data]);
  const lineEggs = useMemo(() => (eggs.data ?? []).filter((e) => e.category === line), [eggs.data, line]);
  useEffect(() => { if (!lineEggs.some((e) => e.id === eggId)) setEggId(lineEggs[0]?.id ?? ""); }, [lineEggs, eggId]);

  if (!prices.data || !catalog.data || !plans.data || !eggs.data) return <Loading error={prices.error ?? catalog.error ?? plans.error ?? eggs.error} />;

  const spec = PRESETS[pick]!;
  const total = priceOf(spec, prices.data.prices);
  const lack = method === "POINTS" && (me.data?.points ?? 0) < total;
  const canPay = !lack && (method !== "BANK_TRANSFER" || !!depositor.trim());
  const canFree = !!name.trim() && !!freePlan && !!eggId;
  const cheapest = priceOf(PRESETS[0]!, prices.data.prices);
  const freeMem = freePlan?.memoryMb ?? 4096, freeDisk = freePlan?.diskMb ?? 20480;
  /** 이미 내 사양이 있으면 새로 사지 말고 추가금으로 늘리게 */
  const mine = (pools.data ?? []).find((p) => p.isOwner && new Date(p.expiresAt) > new Date());
  const upsell = mode === "pool" && !!mine && !another;

  const go = async () => {
    setBusy(true);
    try {
      if (mode === "free") {
        const r = await api<{ id: string }>("/api/servers", { body: { planId: freePlan!.id, name, eggId } });
        router.push(`/servers/${r.id}`);
      } else {
        const r = await api<{ id: string; status: string }>("/api/orders", { body: { type: "POOL", method, payload: { memoryMb: spec.memoryMb, diskMb: spec.diskMb, cpuPercent: spec.cpuPercent }, depositorName: method === "BANK_TRANSFER" ? depositor : undefined } });
        const want = sp.get("for");
        router.push(r.status === "FULFILLED" ? (want ? `/servers?new=${want}` : "/servers") : `/orders/${r.id}`);
      }
    } catch (e) {
      toast.err(e);
      if ((e as { status?: number }).status === 401) router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-8">
      {/* 무료 서버 / 사양 구매: 같은 크기로 나란히 */}
      <div className="grid gap-4 md:grid-cols-2">
        {([
          ["free", "무료 서버", "0원", `RAM ${mb(freeMem)} · 저장공간 ${mb(freeDisk)} · 7일마다 무료 연장`, "/img/thumb/minecraft.webp"],
          ["pool", "사양 구매", `${krw(cheapest)}~`, "RAM 4GB 부터 4GB 씩 · 서버 여러 개를 한 사양으로", "/img/thumb/vps.webp"],
        ] as const).map(([m, t, p, d, img]) => (
          <button key={m} type="button" onClick={() => setMode(m)}
            className={cx("group relative flex items-center gap-5 overflow-hidden rounded-3xl border p-6 text-left transition", mode === m ? "border-accent bg-accent/10 ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:-translate-y-0.5 hover:border-white/25")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt="" className="h-20 w-24 shrink-0 rounded-2xl object-cover" />
            <span className="min-w-0">
              <span className="block text-lg font-bold">{t}</span>
              <span className="mt-0.5 block text-3xl font-extrabold">{p}</span>
              <span className="mt-1 block text-xs text-muted">{d}</span>
            </span>
            {m === "free" && <span className="absolute right-4 top-4 rounded-full bg-ok px-2.5 py-0.5 text-[11px] font-bold text-[#05060a]">FREE</span>}
          </button>
        ))}
      </div>

      {upsell ? (
        <div className="rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.2),transparent)] p-8 text-center">
          <div className="text-xs font-semibold tracking-widest text-muted">이미 내 사양이 있어요</div>
          <div className="mt-2 text-3xl font-extrabold">RAM {mb(mine!.memoryMb)} · CPU {mine!.cpuPercent}%</div>
          <p className="mt-2 text-muted">새로 사지 말고, 남은 기간만큼만 내고 늘리세요.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/servers?upgrade=1" className="rounded-full bg-white px-7 py-3 font-bold text-[#05060a] transition hover:-translate-y-px">추가금 결제로 늘리기</Link>
            <button onClick={() => setAnother(true)} className="rounded-full border border-white/20 px-7 py-3 font-bold transition hover:border-white/50">그래도 새로 사기</button>
          </div>
        </div>
      ) : (
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        {/* 왼쪽: 고르기 */}
        <div className="space-y-6">
          {mode === "pool" ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {PRESETS.map((p, i) => (
                  <button key={p.name} type="button" onClick={() => setPick(i)}
                    className={cx("relative rounded-3xl border p-5 text-left transition", pick === i ? "border-accent bg-accent/10 ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:-translate-y-0.5 hover:border-white/25")}>
                    {p.best && <span className="absolute right-4 top-4 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-white">추천</span>}
                    <div className="text-sm text-muted">RAM</div>
                    <div className="mt-1 text-2xl font-extrabold">{mb(p.memoryMb)}</div>
                    <div className="mt-2 whitespace-nowrap font-bold">{krw(priceOf(p, prices.data!.prices))}<span className="text-xs font-normal text-muted"> /30일</span></div>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {METHODS.map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setMethod(id)} className={cx("rounded-full px-5 py-2.5 text-sm font-semibold transition", method === id ? "bg-white text-[#05060a]" : "border border-line text-muted hover:text-white")}>
                    {label}{id === "POINTS" && me.data ? ` · ${me.data.points.toLocaleString()}P` : ""}
                  </button>
                ))}
              </div>
              {method === "BANK_TRANSFER" && <div className="max-w-xs"><Input className="auth-input" placeholder="입금자명" value={depositor} onChange={(e) => setDepositor(e.target.value)} /></div>}
              {lack && <p className="text-sm text-warn">포인트가 부족해요. <Link href="/points" className="underline">충전하기</Link></p>}
            </>
          ) : freeLines.length === 0 ? <p className="text-muted">지금은 무료 서버를 만들 수 없어요.</p> : (
            <>
              <div className="flex flex-wrap gap-2">
                {freeLines.map((l) => <button key={l.category} onClick={() => setLine(l.category)} className={cx("rounded-full px-5 py-2.5 text-sm font-semibold transition", line === l.category ? "bg-white text-[#05060a]" : "border border-line text-muted hover:text-white")}>{l.title}</button>)}
              </div>
              {lineEggs.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {lineEggs.map((e) => <button key={e.id} onClick={() => setEggId(e.id)} className={cx("rounded-full px-4 py-2 text-xs font-semibold transition", eggId === e.id ? "bg-accent text-white" : "border border-line text-muted hover:text-white")}>{e.name}</button>)}
                </div>
              )}
              <div className="rounded-3xl border border-white/15 bg-white/[0.04] p-2 pl-6 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/25">
                <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && canFree) void go(); }} placeholder="서버 이름" className="w-full bg-transparent py-3 text-xl font-bold outline-none placeholder:text-white/25" />
              </div>
            </>
          )}
        </div>

        {/* 오른쪽: 무엇을 받는지 + 버튼 */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl border border-line bg-white/[0.03] p-6">
            <div className="text-sm text-muted">{mode === "free" ? "무료 서버" : `사양 · RAM ${spec.name}`}</div>
            <dl className="mt-3 divide-y divide-line">
              {mode === "pool" ? (
                <>
                  <Row k="RAM" v={mb(spec.memoryMb)} />
                  <Row k="CPU" v={`${spec.cpuPercent}%`} />
                  <Row k="저장공간" v="20GB" sub="100GB 까지 무료 추가" />
                  <Row k="포트" v="서버마다 100개" />
                  <Row k="DB" v="무제한" />
                  <Row k="백업" v="서버마다 10개" />
                  <Row k="함께 쓰기" v="최대 10명" />
                  <Row k="공격 차단" v="기본 포함" />
                  <Row k="기간" v="30일" />
                </>
              ) : (
                <>
                  <Row k="종류" v={freeLines.find((l) => l.category === line)?.title ?? "-"} />
                  <Row k="RAM" v={mb(freeMem)} />
                  <Row k="저장공간" v={mb(freeDisk)} />
                  <Row k="백업" v="10개" />
                  <Row k="공격 차단" v="기본 포함" />
                  <Row k="기간" v="7일" sub="버튼 한 번으로 무료 연장" />
                </>
              )}
            </dl>
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4"><span className="font-semibold">결제 금액</span><span className="text-3xl font-extrabold text-accent">{mode === "free" ? "무료" : krw(total)}</span></div>
            <button onClick={go} disabled={busy || (mode === "free" ? !canFree : !canPay)}
              className="mt-5 w-full rounded-full bg-white py-3.5 text-base font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">
              {busy ? "처리 중…" : mode === "free" ? "무료로 만들기" : "결제하기"}
            </button>
          </div>
        </aside>
      </div>
      )}
    </div>
  );
}
