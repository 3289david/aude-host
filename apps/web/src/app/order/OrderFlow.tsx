"use client";
import { navTo } from "@/components/TopLoader";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, krw, mb } from "@/lib/api";
import { Input, Loading, useApi, cx, toast } from "@/components/ui";
import { tiersFor, tierFor, planName, type Tier } from "@/lib/plans";
import { KINDS, eggImg } from "../pools/shared";
import { VerifyGate } from "@/components/VerifyGate";
import { McTypePicker } from "@/components/McTypePicker";
import { mcGroups, mcName } from "@/lib/mcTypes";
import { TierTable } from "@/components/TierTable";

/** 종류 이름은 한국어로 */
const kindName = (l: { category: string; title: string }) => KINDS.find((k) => k.id === l.category)?.name ?? l.title;

type Mode = "free" | "pool";
type Method = "GROBLE" | "POINTS" | "BANK_TRANSFER" | "CRYPTO";
type Line = { category: string; title: string; tagline: string };
type Plan = { id: string; category: string; memoryMb: number; diskMb: number; cpuPercent: number; isFree: boolean };
type Egg = { id: string; name: string; category: string; variant: string | null };
type Prices = { prices: { ramPerGbKrw: number; cpuPer100Krw: number } };
type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };
type MyPool = { id: string; memoryMb: number; diskMb: number; cpuPercent: number; expiresAt: string; isOwner: boolean; servers: { category: string }[] };

/** 서버 종류(앱)에 따라 고를 수 있는 크기와 가격이 다르다 (결제 검증과 같은 표) */
const presetsFor = (category?: string | null): Tier[] => tiersFor(category);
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

type Preview = { amount: number; discount: number; label: string; total: number };
/** 결제 전 할인 미리 보기 (이벤트 할인 · 내 쿠폰 중 가장 큰 것). 화면에는 아무것도 그리지 않는다 */
function PreviewFetcher({ type, payload, onResult }: { type: string; payload: Record<string, unknown>; onResult: (p: Preview | null) => void }) {
  const key = JSON.stringify([type, payload]);
  useEffect(() => {
    let off = false;
    api<Preview>("/api/orders/preview", { body: { type, payload } }).then((r) => { if (!off) onResult(r); }).catch(() => { if (!off) onResult(null); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

export function OrderFlow() {
  const sp = useSearchParams();
  const router = useRouter();
  // 모드 · 단계는 주소에 둔다: 새로고침 · 뒤로 가기에도 그대로. 모드가 없으면 무료/유료 고르는 화면부터
  const mode: Mode | null = sp.get("mode") === "pool" || sp.get("upgrade") ? "pool" : sp.get("mode") === "free" ? "free" : null;

  // 유료 서버 구매 / 업그레이드
  const prices = useApi<Prices>("/api/pools/prices");
  const [pv, setPv] = useState<Preview | null>(null);
  const me = useApi<{ points: number; emailVerified: boolean; phoneVerified: boolean }>("/api/me");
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
  useEffect(() => { const l = sp.get("line"); if (l) setLine(l); }, [sp]);
  const [eggId, setEggId] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  // 무료 서버: 이메일 · 휴대폰 인증을 마쳤는지 (위에서 먼저 보여 준다)
  const [verified, setVerified] = useState(false);

  const freePlan = useMemo(() => (plans.data ?? []).find((p) => p.category === line && p.isFree), [plans.data, line]);
  const freeLines = useMemo(() => (catalog.data ?? []).filter((l) => !HIDDEN.includes(l.category) && (plans.data ?? []).some((p) => p.category === l.category && p.isFree)), [catalog.data, plans.data]);
  // 유료 서버로 만들 수 있는 종류 (템플릿이 있는 것)
  const paidLines = useMemo(() => (catalog.data ?? []).filter((l) => !HIDDEN.includes(l.category) && (eggs.data ?? []).some((e) => e.category === l.category)), [catalog.data, eggs.data]);
  // 앱은 Node.js · Python · Java 세 가지만 고른다
  const lineEggs = useMemo(() => (eggs.data ?? []).filter((e) => e.category === line && (line !== "APP" || ["nodejs", "python", "java"].includes(e.variant ?? ""))), [eggs.data, line]);
  useEffect(() => { if (!lineEggs.some((e) => e.id === eggId)) setEggId((line === "MINECRAFT" ? mcGroups(lineEggs).first : lineEggs[0])?.id ?? ""); }, [lineEggs, eggId, line]);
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
  // 할인이 붙으면 낼 돈 (미리 보기 금액이 지금 고른 금액과 같을 때만 믿는다)
  const disc = pv && pv.amount === amount && pv.discount > 0 ? pv : null;
  const total = disc ? disc.total : amount;
  const previewPayload: Record<string, unknown> | null = mode !== "pool" ? null : up ? { poolId: mine!.id, ...target(spec) } : eggId ? { memoryMb: spec.memoryMb, diskMb: spec.diskMb, cpuPercent: spec.cpuPercent, eggId } : null;
  const gift = mode === "pool" && !up && !!disc && total === 0;
  const lack = !gift && method === "POINTS" && (me.data?.points ?? 0) < total;
  const canPay = !lack && !smaller(spec) && (gift || method !== "BANK_TRANSFER" || !!depositor.trim()) && (up || (!!name.trim() && !!eggId));
  const canFree = verified && !!name.trim() && !!freePlan && !!eggId;
  // 가장 싼 유료 서버 (모든 종류 중)
  const cheapest = Math.min(...[...paidLines.map((l) => l.category), "MINECRAFT", "DISCORD_BOT", "DATABASE"].map((c) => tiersFor(c)[0]?.priceKrw ?? Infinity)); // 가장 싼 요금제 (봇 · DB 500원부터)
  const moreDisk = cat === "DATABASE" ? undefined : "100GB 까지 무료 추가"; // DB 는 적힌 만큼만
  const freeMem = freePlan?.memoryMb ?? 2048, freeDisk = freePlan?.diskMb ?? 20480;

  // ───── 단계: 한 페이지에 하나씩 고른다 ─────
  type Step = "mode" | "kind" | "verify" | "size" | "loader" | "name" | "pay";
  const needVerify = mode === "free" && !(me.data?.emailVerified && me.data?.phoneVerified);
  const needLoader = lineEggs.length > 1;
  const STEPS: Step[] = !mode ? ["mode"]
    : mode === "free" ? ["mode", "kind", ...(needVerify ? ["verify" as const] : []), ...(needLoader ? ["loader" as const] : []), "name"]
    : up ? ["size", "pay"]
    : ["mode", "kind", "size", ...(needLoader ? ["loader" as const] : []), "name", "pay"];
  // 주소에 단계가 없으면: 종류 · 크기가 이미 정해져 왔으면 그다음부터
  const after = (s: Step) => STEPS[STEPS.indexOf(s) + 1] ?? s;
  const fallback: Step = !mode ? "mode" : up ? "size" : !sp.get("line") ? "kind" : mode === "pool" && sp.get("ram") ? after("size") : after("kind");
  const want: Step = (STEPS as string[]).includes(sp.get("step") ?? "") ? (sp.get("step") as Step) : fallback;
  // 새로고침으로 이름이 비었으면 결제 대신 이름 단계를 보여 준다
  const cur: Step = want === "pay" && !up && !name.trim() ? "name" : want;
  const at = STEPS.indexOf(cur);
  const goTo = (s: Step, extra: Record<string, string | null> = {}) => {
    const q = new URLSearchParams(sp.toString());
    q.set("step", s);
    for (const [k, v] of Object.entries(extra)) { if (v === null) q.delete(k); else q.set(k, v); }
    router.push(`/order?${q.toString()}`, { scroll: false });
    window.scrollTo({ top: 0 });
  };
  const next = () => { const n = STEPS[at + 1]; if (n) goTo(n, cur === "size" ? { line, ram: String(spec.memoryMb / 1024) } : { line }); };
  const back = () => { if (at > 0) router.back(); else navTo(router, "/order"); };
  const lines = mode === "free" ? freeLines : paidLines;
  const lineName = (() => { const l = lines.find((x) => x.category === line); return l ? kindName(l) : "-"; })();
  const loaderTitle = line === "MINECRAFT" ? "어떤 마크 서버를 만들까요?" : line === "APP" ? "어떤 언어로 만들었나요?" : "어떤 방식으로 할까요?";
  const TITLE: Record<Step, string> = { mode: "어떤 서버를 받을까요?", kind: "어떤 서버인가요?", verify: "먼저 인증해 주세요", size: up ? "더 큰 크기를 고르세요" : "크기를 고르세요", loader: loaderTitle, name: "이름을 지어 주세요", pay: "결제할게요" };
  const PIC: Partial<Record<Step, string>> = { verify: "/img/order/verify.webp", size: "/img/order/size.webp", loader: "/img/order/version.webp", name: "/img/order/name.webp", pay: "/img/order/pay.webp" };
  const canNext = cur === "kind" ? lines.some((l) => l.category === line) : cur === "verify" ? verified : cur === "size" ? !smaller(spec) : cur === "loader" ? !!eggId : cur === "name" ? !!name.trim() && !!eggId : true;
  const last = at === STEPS.length - 1;
  const egg = lineEggs.find((e) => e.id === eggId), eggName = egg && (line === "MINECRAFT" ? mcName(egg) : egg.name);

  const go = async () => {
    setBusy(true);
    try {
      if (mode === "free") {
        const r = await api<{ id: string }>("/api/servers", { body: { planId: freePlan!.id, name, eggId } });
        navTo(router, `/servers/${r.id}`);
      } else {
        // 새 유료 서버: 고른 크기 + 종류 · 이름. 결제가 끝나면 서버가 바로 만들어진다
        const payload = up ? { poolId: mine!.id, ...target(spec) } : { memoryMb: spec.memoryMb, diskMb: spec.diskMb, cpuPercent: spec.cpuPercent, serverName: name.trim(), eggId };
        const r = await api<{ id: string; status: string; serverId: string | null }>("/api/orders", { body: { type: up ? "POOL_UPGRADE" : "POOL", method, payload, depositorName: method === "BANK_TRANSFER" ? depositor : undefined } });
        if (r.status === "FULFILLED") { router.refresh(); if (up) toast.ok("업그레이드했어요. 서버를 다시 시작하면 적용돼요."); }
        navTo(router, r.serverId ? `/servers/${r.serverId}` : r.status === "FULFILLED" ? "/servers" : `/orders/${r.id}`);
      }
    } catch (e) {
      toast.err(e);
      if ((e as { status?: number }).status === 401) navTo(router, `/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    } finally { setBusy(false); }
  };

  const card = (on: boolean) => cx("rounded-3xl border text-left transition", on ? "border-accent bg-accent/10 ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:-translate-y-0.5 hover:border-white/25");
  // 오른쪽 요약: 종류를 고른 다음부터 보여 준다
  const showAside = cur !== "mode" && cur !== "kind";

  /** 오른쪽: 무엇을 받는지 (기본 제공) + 금액 */
  const aside = (
    <aside className="lg:sticky lg:top-24 lg:self-start">
      <div className="rounded-3xl border border-line bg-white/[0.03] p-6">
        <div className="text-sm text-muted">{mode === "free" ? `무료 서버 · ${lineName}` : up ? "업그레이드" : `${lineName} · ${spec.name}`}</div>
        <dl className="mt-3 divide-y divide-line">
          {up ? (
            <>
              <Row k="RAM" v={`${mb(mine!.memoryMb)} → ${mb(spec.memoryMb)}`} />
              <Row k="CPU" v={`${vcpu(mine!.cpuPercent)} → ${vcpu(target(spec).cpuPercent)}`} />
              <Row k="트래픽" v="무제한" />
              <Row k="저장공간" v={spec.diskMb > mine!.diskMb ? `${mb(mine!.diskMb)} → ${mb(spec.diskMb)}` : "그대로"} sub={moreDisk} />
              <Row k="남은 기간" v={`${daysLeft}일`} sub="이 기간만큼만 내요 · 만료일 그대로" />
              <Row k="안의 서버" v="그대로" sub="끄지 않고 바로 늘어나요" />
            </>
          ) : mode === "pool" ? (
            <>
              {name.trim() && <Row k="이름" v={name} />}
              {eggName && <Row k={line === "MINECRAFT" ? "종류" : "방식"} v={eggName} />}
              <Row k="RAM" v={mb(spec.memoryMb)} />
              <Row k="CPU" v={vcpu(spec.cpuPercent)} />
              <Row k="트래픽" v="무제한" />
              <Row k="저장공간" v={mb(spec.diskMb)} sub={moreDisk} />
              <Row k="포트" v="서버마다 100개" />
              <Row k="백업" v="서버마다 10개" />
              <Row k="공격 차단" v="기본 포함" />
              <Row k="기간" v="30일" />
            </>
          ) : (
            <>
              {name.trim() && <Row k="이름" v={name} />}
              {eggName && <Row k={line === "MINECRAFT" ? "종류" : "방식"} v={eggName} />}
              <Row k="RAM" v={mb(freeMem)} />
              <Row k="CPU" v={vcpu(freePlan?.cpuPercent ?? 100)} />
              <Row k="저장공간" v={mb(freeDisk)} sub={moreDisk} />
              <Row k="트래픽" v="무제한" />
              <Row k="백업" v="10개" />
              <Row k="공격 차단" v="기본 포함" />
              <Row k="기간" v="7일" sub="버튼 한 번으로 무료 연장" />
            </>
          )}
        </dl>
        {mode !== "free" && disc && (
          <div className="mt-4 space-y-1 border-t border-line pt-4 text-sm">
            <div className="flex justify-between text-muted"><span>원래 금액</span><span className="line-through">{krw(amount)}</span></div>
            <div className="flex justify-between text-[#a3e68c]"><span>{disc.label}</span><span>-{krw(disc.discount)}</span></div>
          </div>
        )}
        <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4"><span className="font-semibold">{up ? "업그레이드 금액" : "결제 금액"}</span><span className="text-3xl font-extrabold text-accent">{mode === "free" ? "무료" : krw(total)}</span></div>
        {previewPayload && <PreviewFetcher type={up ? "POOL_UPGRADE" : "POOL"} payload={previewPayload} onResult={setPv} />}
      </div>
    </aside>
  );

  return (
    <div className="mx-auto max-w-6xl pb-28">
      {/* 단계 표시 */}
      {STEPS.length > 1 && (
        <div className="mb-8 flex gap-1.5">
          {STEPS.map((x, i) => <div key={x} className={cx("h-1.5 flex-1 rounded-full", i <= at ? "bg-gradient-to-r from-accent to-[#c4b2ff]" : "bg-white/10")} />)}
        </div>
      )}
      <div className={cx("grid gap-6", showAside && "lg:grid-cols-[1fr_340px]")}>
      <div key={cur} className="tab-in-r min-w-0 space-y-6">
        <div className="flex items-center gap-4">
          {/* 단계마다 그림 */}
          {PIC[cur] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={PIC[cur]!} alt="" className="h-16 w-16 shrink-0 object-contain [mask-image:radial-gradient(closest-side,#000_70%,transparent)] md:h-20 md:w-20" />
          )}
          <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">{TITLE[cur]}</h2>
        </div>

        {/* 무료 / 유료 */}
        {cur === "mode" && (
          <div className="grid gap-4 md:grid-cols-2">
            {([
              ["free", "무료 서버", "0원", "마크 1개 또는 작은 서버 2개 · 7일마다 무료 연장", "/img/order/free.webp"],
              ["pool", "유료 서버", `${krw(cheapest)}~`, "종류마다 알맞은 크기 · 여러 개 구매 가능", "/img/order/paid.webp"],
            ] as const).map(([m, t, p, d, img]) => (
              <button key={m} type="button" onClick={() => goTo("kind", { mode: m, ram: null, upgrade: null })} className={cx("group relative flex items-center gap-5 overflow-hidden p-6", card(mode === m))}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt="" className="h-24 w-24 shrink-0 object-contain [mask-image:radial-gradient(closest-side,#000_70%,transparent)]" />
                <span className="min-w-0">
                  <span className="block text-lg font-bold">{t}</span>
                  <span className="mt-0.5 block text-3xl font-extrabold">{p}</span>
                  <span className="mt-1 block text-xs text-muted">{d}</span>
                </span>
                {m === "free" && <span className="absolute right-4 top-4 rounded-full bg-ok px-2.5 py-0.5 text-[11px] font-bold text-[#05060a]">FREE</span>}
              </button>
            ))}
          </div>
        )}

        {/* 종류 */}
        {cur === "kind" && (lines.length === 0 ? <p className="text-muted">지금은 만들 수 있는 서버가 없어요.</p> : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {lines.map((l) => {
              const k = KINDS.find((x) => x.id === l.category);
              return (
                <button key={l.category} type="button" onClick={() => { setLine(l.category); const n = STEPS[at + 1]; if (n) goTo(n, { line: l.category }); }} className={cx("overflow-hidden", card(line === l.category))}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {k && <img src={`/img/thumb/${k.img}.webp`} alt="" className="aspect-[16/9] w-full object-cover" />}
                  <div className="px-4 py-3 text-base font-bold md:text-lg">{kindName(l)}</div>
                  {mode === "pool" && <div className="px-4 pb-3 text-xs text-muted">{krw(tiersFor(l.category)[0]?.priceKrw ?? 0)}부터</div>}
                </button>
              );
            })}
          </div>
        ))}

        {/* 인증 (무료) */}
        {cur === "verify" && (
          <>
            <VerifyGate onReady={setVerified} title="무료 서버는 이메일 · 휴대폰 인증 뒤에 받을 수 있어요" />
            {verified && <p className="text-sm text-ok">인증을 모두 마쳤어요. 다음으로 넘어가세요.</p>}
          </>
        )}

        {/* 크기 */}
        {cur === "size" && (
          <TierTable tiers={PRESETS} selected={spec.memoryMb} onPick={(t) => setPickMb(t.memoryMb)}
            disabled={(t) => smaller(t)} badge={(t) => (up && t.memoryMb === mine!.memoryMb ? "지금" : !up && t.best ? "추천" : null)}
            price={(t) => (up ? <>+{krw(costOf(t))}</> : <>{krw(costOf(t))}</>)} />
        )}

        {/* 버전 · 언어 */}
        {cur === "loader" && line === "MINECRAFT" && <McTypePicker eggs={lineEggs} value={eggId} onPick={setEggId} />}
        {cur === "loader" && line !== "MINECRAFT" && (
          <div className="@container"><div className="grid grid-cols-2 gap-3 @xl:grid-cols-3">
            {lineEggs.map((e) => (
              <button key={e.id} type="button" onClick={() => setEggId(e.id)} className={cx("group overflow-hidden", card(eggId === e.id))}>
                <div className="overflow-hidden bg-[#0b0d14]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={eggImg(e.variant, line)} alt="" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" />
                </div>
                <div className="flex items-center gap-2 px-4 py-3">
                  <span className={cx("h-4 w-4 shrink-0 rounded-full border-2", eggId === e.id ? "border-accent bg-accent shadow-[inset_0_0_0_3px_#0b0d14]" : "border-white/30")} />
                  <span className="min-w-0 break-keep text-sm font-bold @xs:text-base">{e.name}</span>
                </div>
              </button>
            ))}
          </div></div>
        )}

        {/* 이름 */}
        {cur === "name" && (
          <div className="rounded-3xl border border-white/15 bg-white/[0.04] p-2 pl-6 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/25">
            <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { if (last ? (mode === "free" ? canFree : canPay) : canNext) { if (last) void go(); else next(); } } }}
              placeholder={line === "MINECRAFT" ? "우리 야생 서버" : line === "DISCORD_BOT" ? "내 디스코드 봇" : "내 서버"} className="w-full bg-transparent py-3 text-xl font-bold outline-none placeholder:text-white/25" />
          </div>
        )}

        {/* 결제 수단 */}
        {cur === "pay" && gift && <p className="break-keep text-lg">첫 30일은 돈을 내지 않아요. 더 쓰고 싶을 때만 30일에 {krw(amount)}으로 연장하면 돼요.</p>}
        {cur === "pay" && !gift && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {METHODS.map(([id, label]) => (
                <button key={id} type="button" onClick={() => setMethod(id)} className={cx("rounded-full px-5 py-2.5 text-sm font-semibold transition", method === id ? "bg-white text-[#05060a]" : "border border-line text-muted hover:text-white")}>
                  {label}{id === "POINTS" && me.data ? ` · ${me.data.points.toLocaleString()}P` : ""}
                </button>
              ))}
            </div>
            {method === "BANK_TRANSFER" && <div className="max-w-xs"><Input className="auth-input" placeholder="입금자명" value={depositor} onChange={(e) => setDepositor(e.target.value)} /></div>}
            {lack && <p className="text-sm text-warn">포인트가 부족해요. <Link href="/points" className="underline">충전하기</Link></p>}
          </div>
        )}
      </div>
      {showAside && aside}
      </div>

      {/* 아래: 이전 · 다음 */}
      {cur !== "mode" && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/85 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 md:pl-64">
            <button type="button" onClick={back} className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">이전</button>
            <span className="text-sm text-muted">{at + 1} / {STEPS.length}</span>
            {last ? (
              <button type="button" onClick={go} disabled={busy || (mode === "free" ? !canFree : !canPay)} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">
                {busy ? "처리 중…" : mode === "free" ? "무료로 만들기" : up ? "업그레이드하기" : gift ? "무료로 받기" : `${krw(total)} 결제하기`}
              </button>
            ) : (
              <button type="button" onClick={next} disabled={!canNext} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">다음</button>
            )}
          </div>
        </div>
      )}
      {/* 무료: 인증 단계를 건너뛰어도 인증 상태는 계속 확인한다 */}
      {mode === "free" && cur !== "verify" && <div className="hidden"><VerifyGate onReady={setVerified} /></div>}
    </div>
  );
}
