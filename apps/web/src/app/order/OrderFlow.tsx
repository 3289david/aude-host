"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, krw, mb } from "@/lib/api";
import { Input, Loading, useApi, cx, toast } from "@/components/ui";
import { tiersFor, tierFor, planName } from "@/lib/plans";
import { KINDS } from "../pools/shared";
import { VerifyGate } from "@/components/VerifyGate";

/** 종류 이름은 한국어로 */
const kindName = (l: { category: string; title: string }) => KINDS.find((k) => k.id === l.category)?.name ?? l.title;

type Mode = "free" | "pool";
type Method = "GROBLE" | "POINTS" | "BANK_TRANSFER" | "CRYPTO";
type Line = { category: string; title: string; tagline: string };
type Plan = { id: string; category: string; memoryMb: number; diskMb: number; cpuPercent: number; isFree: boolean };
type Egg = { id: string; name: string; category: string };
type Prices = { prices: { ramPerGbKrw: number; cpuPer100Krw: number } };
type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };
type MyPool = { id: string; memoryMb: number; cpuPercent: number; expiresAt: string; isOwner: boolean; servers: { category: string }[] };

/** 서버 종류(앱)에 따라 고를 수 있는 크기와 가격이 다르다 (결제 검증과 같은 표) */
const presetsFor = (category?: string | null): (Spec & { name: string; fit: string; best?: boolean })[] => tiersFor(category);
const METHODS: [Method, string][] = [["GROBLE", "카드"], ["POINTS", "포인트"], ["BANK_TRANSFER", "무통장"], ["CRYPTO", "가상화폐"]];
/** 새로 만들 때 안 보여 주는 종류: 일반 사용자에게는 4가지만 (마크 · 디스코드 봇 · 웹사이트 · 데이터베이스) */
const HIDDEN = ["LAVALINK", "VOICE", "TELEGRAM_BOT", "GAME", "GENERAL"];
/** CPU 100% = 1 vCPU */
const vcpu = (n: number) => `${+(n / 100).toFixed(2)} vCPU`;
const round10 = (n: number) => Math.max(10, Math.ceil(n / 10) * 10);
/** 30일 가격: 종류별 요금제 표 가격 (표에 없는 예전 크기는 RAM 1GB 당 계산) */
const monthlyOf = (category: string | null | undefined, s: { memoryMb: number; cpuPercent: number }, p: Prices["prices"]) => tierFor(category, s.memoryMb)?.priceKrw ?? (s.memoryMb / 1024) * p.ramPerGbKrw + (s.cpuPercent / 100) * p.cpuPer100Krw;

/** 오른쪽 요약 한 줄 */
const Row = ({ k, v, sub }: { k: string; v: ReactNode; sub?: string }) => (
  <div className="flex items-baseline justify-between gap-3 py-2.5"><dt className="text-sm text-muted">{k}</dt><dd className="text-right text-sm font-bold">{v}{sub && <span className="block text-[11px] font-normal text-muted">{sub}</span>}</dd></div>
);

export function OrderFlow() {
  const sp = useSearchParams();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(sp.get("mode") === "pool" ? "pool" : sp.get("mode") === "free" || sp.get("line") ? "free" : "pool");

  // 유료 서버 구매 / 업그레이드
  const prices = useApi<Prices>("/api/pools/prices");
  const me = useApi<{ points: number }>("/api/me");
  const pools = useApi<MyPool[]>("/api/pools");
  /** 고른 크기 (메모리 MB). 종류를 바꾸면 그 종류에 없는 크기는 추천 크기로 */
  const [pickMb, setPickMb] = useState(() => Math.round(Number(sp.get("ram") ?? 0) * 1024));
  const [method, setMethod] = useState<Method>("GROBLE");
  const [depositor, setDepositor] = useState("");
  // 무료 서버
  const catalog = useApi<Line[]>("/api/catalog");
  const plans = useApi<Plan[]>("/api/plans");
  const eggs = useApi<Egg[]>("/api/eggs");
  const [line, setLine] = useState(sp.get("line") ?? "MINECRAFT");
  const [eggId, setEggId] = useState("");
  const [name, setName] = useState("");
  // 앱 종류를 먼저 고른 다음에 크기를 고른다 (주소로 종류가 정해져 오면 바로 크기부터)
  const [typed, setTyped] = useState(!!sp.get("line"));
  const [busy, setBusy] = useState(false);
  // 무료 서버: 이메일 · 휴대폰 인증을 마쳤는지 (위에서 먼저 보여 준다)
  const [verified, setVerified] = useState(false);

  const freePlan = useMemo(() => (plans.data ?? []).find((p) => p.category === line && p.isFree), [plans.data, line]);
  const freeLines = useMemo(() => (catalog.data ?? []).filter((l) => !HIDDEN.includes(l.category) && (plans.data ?? []).some((p) => p.category === l.category && p.isFree)), [catalog.data, plans.data]);
  // 유료 서버로 만들 수 있는 종류 (템플릿이 있는 것)
  const paidLines = useMemo(() => (catalog.data ?? []).filter((l) => !HIDDEN.includes(l.category) && (eggs.data ?? []).some((e) => e.category === l.category)), [catalog.data, eggs.data]);
  const lineEggs = useMemo(() => (eggs.data ?? []).filter((e) => e.category === line), [eggs.data, line]);
  useEffect(() => { if (!lineEggs.some((e) => e.id === eggId)) setEggId(lineEggs[0]?.id ?? ""); }, [lineEggs, eggId]);
  // 고른 종류를 지금 만들 수 없으면 만들 수 있는 첫 종류로
  useEffect(() => {
    const list = mode === "free" ? freeLines : paidLines;
    if (list.length && !list.some((l) => l.category === line)) setLine(list[0]!.category);
  }, [mode, freeLines, paidLines, line]);

  /** ?upgrade=<id> 로 오면 그 유료 서버의 업그레이드: 고른 크기까지 남은 기간만큼만 낸다 */
  const upId = sp.get("upgrade");
  const mine = upId ? (pools.data ?? []).find((p) => p.id === upId && p.isOwner && new Date(p.expiresAt) > new Date()) : undefined;
  // 가격 · 크기는 종류에 따라: 업그레이드면 그 서버의 종류, 새로 사면 고른 종류
  const cat = mine ? mine.servers[0]?.category ?? null : line;
  const PRESETS = presetsFor(cat);
  // 업그레이드: 처음 고른 크기는 지금보다 한 단계 큰 것
  useEffect(() => {
    if (!mine) return;
    const next = presetsFor(mine.servers[0]?.category).find((p) => p.memoryMb > mine.memoryMb);
    if (next) setPickMb(next.memoryMb);
  }, [mine?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!prices.data || !catalog.data || !plans.data || !eggs.data || !pools.data) return <Loading error={prices.error ?? catalog.error ?? plans.error ?? eggs.error ?? pools.error} />;

  const pr = prices.data.prices;
  const up = mode === "pool" && !!mine;
  const daysLeft = mine ? Math.max(1, Math.ceil((new Date(mine.expiresAt).getTime() - Date.now()) / 86_400_000)) : 30;
  const target = (p: Spec) => (mine ? { memoryMb: p.memoryMb, cpuPercent: Math.max(p.cpuPercent, mine.cpuPercent) } : p);
  const smaller = (p: Spec) => up && p.memoryMb <= mine!.memoryMb;
  const monthly = (x: { memoryMb: number; cpuPercent: number }, p: Prices["prices"]) => monthlyOf(cat, x, p);
  const costOf = (p: Spec) => {
    if (!up) return round10(monthly(p, pr));
    const raw = ((monthly(target(p), pr) - monthly(mine!, pr)) * Math.min(daysLeft, 30)) / 30;
    return raw <= 0 ? 0 : round10(raw);
  };

  const spec = PRESETS.find((p) => p.memoryMb === pickMb) ?? PRESETS.find((p) => p.best) ?? PRESETS[0]!;
  const amount = costOf(spec);
  const lack = method === "POINTS" && (me.data?.points ?? 0) < amount;
  const canPay = !lack && !smaller(spec) && (method !== "BANK_TRANSFER" || !!depositor.trim()) && (up || (typed && !!name.trim() && !!eggId));
  const canFree = verified && !!name.trim() && !!freePlan && !!eggId;
  // 가장 싼 유료 서버 (모든 종류 중)
  const cheapest = Math.min(...paidLines.map((l) => tiersFor(l.category)[0]?.priceKrw ?? Infinity), round10(monthly(PRESETS[0]!, pr)));
  const freeMem = freePlan?.memoryMb ?? 4096, freeDisk = freePlan?.diskMb ?? 20480;

  /** 종류 · 템플릿 · 이름 (무료 서버 · 새 유료 서버 같이 씀) */
  /** 1단계: 어떤 서버인지 (큰 카드) */
  const typePicker = (lines: Line[]) => (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {lines.map((l) => {
        const k = KINDS.find((x) => x.id === l.category);
        const on = (mode === "free" || typed) && line === l.category;
        return (
          <button key={l.category} type="button" onClick={() => { setLine(l.category); setTyped(true); }}
            className={cx("overflow-hidden rounded-3xl border text-left transition hover:-translate-y-0.5", on ? "border-accent ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:border-white/25")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {k && <img src={`/img/thumb/${k.img}.webp`} alt="" className="aspect-[16/9] w-full object-cover" />}
            <div className="px-4 py-3 text-base font-bold md:text-lg">{kindName(l)}</div>
          </button>
        );
      })}
    </div>
  );

  /** 마지막 단계: 템플릿 · 이름 */
  const namePicker = () => (
            <>
              {lineEggs.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {lineEggs.map((e) => <button key={e.id} onClick={() => setEggId(e.id)} className={cx("rounded-full px-4 py-2 text-xs font-semibold transition", eggId === e.id ? "bg-accent text-white" : "border border-line text-muted hover:text-white")}>{e.name}</button>)}
                </div>
              )}
              <div className="rounded-3xl border border-white/15 bg-white/[0.04] p-2 pl-6 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/25">
                <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (mode === "free" ? canFree : canPay)) void go(); }} placeholder="서버 이름" className="w-full bg-transparent py-3 text-xl font-bold outline-none placeholder:text-white/25" />
              </div>
            </>
  );

  /** 단계 제목 */
  const step = (n: number, title: string) => <h3 className="text-lg font-bold"><span className="mr-2 text-accent">{n}</span>{title}</h3>;

  const go = async () => {
    setBusy(true);
    try {
      if (mode === "free") {
        const r = await api<{ id: string }>("/api/servers", { body: { planId: freePlan!.id, name, eggId } });
        router.push(`/servers/${r.id}`);
      } else {
        // 새 유료 서버: 고른 크기 + 종류 · 이름. 결제가 끝나면 서버가 바로 만들어진다
        const payload = up ? { poolId: mine!.id, ...target(spec) } : { memoryMb: spec.memoryMb, diskMb: spec.diskMb, cpuPercent: spec.cpuPercent, serverName: name.trim(), eggId };
        const r = await api<{ id: string; status: string; serverId: string | null }>("/api/orders", { body: { type: up ? "POOL_UPGRADE" : "POOL", method, payload, depositorName: method === "BANK_TRANSFER" ? depositor : undefined } });
        if (r.status === "FULFILLED") { router.refresh(); if (up) toast.ok("업그레이드했어요."); }
        router.push(r.serverId ? `/servers/${r.serverId}` : r.status === "FULFILLED" ? "/servers" : `/orders/${r.id}`);
      }
    } catch (e) {
      toast.err(e);
      if ((e as { status?: number }).status === 401) router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-8">
      {/* 무료 서버 / 유료 서버(또는 업그레이드): 같은 크기로 나란히 */}
      <div className="grid gap-4 md:grid-cols-2">
        {([
          ["free", "무료 서버", "0원", `RAM ${mb(freeMem)} · 저장공간 ${mb(freeDisk)} · 7일마다 무료 연장`, "/img/thumb/minecraft.webp"],
          mine
            ? ["pool", "업그레이드", `RAM ${mb(mine.memoryMb)}`, "더 크게 바꿔요 · 남은 기간만큼만 내요", "/img/thumb/vps.webp"]
            : ["pool", "유료 서버", `${krw(cheapest)}~`, "종류마다 알맞은 크기 · 여러 개 구매 가능", "/img/thumb/vps.webp"],
        ] as const).map(([m, t, p, d, img]) => (
          <button key={m} type="button" onClick={() => setMode(m as Mode)}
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

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        {/* 왼쪽: 고르기 */}
        <div className="space-y-6">
          {mode === "free" && <VerifyGate onReady={setVerified} />}
          {mode === "pool" ? (
            <>
              {!up && <>{step(1, "어떤 서버인가요?")}{typePicker(paidLines)}</>}
              {(up || typed) && <>
              {step(up ? 1 : 2, up ? "더 큰 크기를 고르세요" : "크기를 고르세요")}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                {PRESETS.map((p, i) => {
                  const off = smaller(p);
                  const now = up && p.memoryMb === mine!.memoryMb;
                  return (
                    <button key={p.memoryMb} type="button" disabled={off} onClick={() => setPickMb(p.memoryMb)}
                      className={cx("relative rounded-2xl border p-4 text-left transition disabled:cursor-default disabled:opacity-35", spec.memoryMb === p.memoryMb && !off ? "border-accent bg-accent/10 ring-2 ring-accent/50" : "border-line bg-white/[0.03] enabled:hover:-translate-y-0.5 enabled:hover:border-white/25")}>
                      {now ? <span className="absolute right-4 top-4 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">지금</span>
                        : !up && p.best && <span className="absolute right-4 top-4 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-white">추천</span>}
                      <div className="text-2xl font-extrabold">{mb(p.memoryMb)}</div>
                      <div className="mt-0.5 text-xs font-semibold text-accent">{p.name}</div>
                      <div className="mt-1 text-sm text-muted">{p.fit}</div>
                      <div className="mt-2 whitespace-nowrap font-bold">
                        {off ? <span className="font-normal text-muted">-</span> : up ? <>+{krw(costOf(p))}</> : <>{krw(costOf(p))}<span className="text-xs font-normal text-muted"> /30일</span></>}
                      </div>
                    </button>
                  );
                })}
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
              {!up && <>{step(3, "이름을 지어 주세요")}{namePicker()}</>}
              </>}
            </>
          ) : freeLines.length === 0 ? <p className="text-muted">지금은 무료 서버를 만들 수 없어요.</p> : (
            <>{typePicker(freeLines)}{namePicker()}</>

          )}
        </div>

        {/* 오른쪽: 무엇을 받는지 + 버튼 */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl border border-line bg-white/[0.03] p-6">
            <div className="text-sm text-muted">{mode === "free" ? "무료 서버" : up ? `업그레이드 · ${planName(mine!.memoryMb)} → ${spec.name}` : `${spec.name} · 메모리 ${mb(spec.memoryMb)}`}</div>
            <dl className="mt-3 divide-y divide-line">
              {up ? (
                <>
                  <Row k="RAM" v={`${mb(mine!.memoryMb)} → ${mb(spec.memoryMb)}`} />
                  <Row k="CPU" v={`${vcpu(mine!.cpuPercent)} → ${vcpu(target(spec).cpuPercent)}`} />
                  <Row k="트래픽" v="무제한" />
                  <Row k="저장공간" v="그대로" sub="100GB 까지 무료 추가" />
                  <Row k="남은 기간" v={`${daysLeft}일`} sub="이 기간만큼만 내요 · 만료일 그대로" />
                  <Row k="안의 서버" v="그대로" sub="끄지 않고 바로 늘어나요" />
                </>
              ) : mode === "pool" ? (
                <>
                  <Row k="종류" v={(() => { const l = paidLines.find((x) => x.category === line); return l ? kindName(l) : "-"; })()} />
                  <Row k="RAM" v={mb(spec.memoryMb)} />
                  <Row k="CPU" v={vcpu(spec.cpuPercent)} />
                  <Row k="트래픽" v="무제한" />
                  <Row k="저장공간" v={mb(spec.diskMb)} sub="100GB 까지 무료 추가" />
                  <Row k="포트" v="서버마다 100개" />
                  <Row k="DB" v="무제한" />
                  <Row k="백업" v="서버마다 10개" />
                  <Row k="공격 차단" v="기본 포함" />
                  <Row k="기간" v="30일" />
                </>
              ) : (
                <>
                  <Row k="종류" v={(() => { const l = freeLines.find((x) => x.category === line); return l ? kindName(l) : "-"; })()} />
                  <Row k="RAM" v={mb(freeMem)} />
                  <Row k="저장공간" v={mb(freeDisk)} />
                  <Row k="트래픽" v="무제한" />
                  <Row k="백업" v="10개" />
                  <Row k="공격 차단" v="기본 포함" />
                  <Row k="기간" v="7일" sub="버튼 한 번으로 무료 연장" />
                </>
              )}
            </dl>
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4"><span className="font-semibold">{up ? "업그레이드 금액" : "결제 금액"}</span><span className="text-3xl font-extrabold text-accent">{mode === "free" ? "무료" : krw(amount)}</span></div>
            <button onClick={go} disabled={busy || (mode === "free" ? !canFree : !canPay)}
              className="mt-5 w-full rounded-full bg-white py-3.5 text-base font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">
              {busy ? "처리 중…" : mode === "free" ? "무료로 만들기" : up ? "업그레이드하기" : "결제하기"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
