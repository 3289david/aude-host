"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, krw } from "@/lib/api";
import { COUNT_OFF, MAX_DOMAINS, nextCount, type Plan } from "@aude/core/domainPrice";
import { Button, toast, cx } from "@/components/ui";
import { Name } from "../Tile";

type Check = { domain: string; status: "available" | "taken" | "unknown" | "added"; priceKrw: number | null; renewKrw: number | null };
const SETS = [["main", "가장 많이 써요"], ["ideas", "이런 이름은 어때요"], ["tech", "개발과 게임"], ["shop", "가게와 저렴한 도메인"]] as const;
const NOSALE = "아직 팔지 않는 도메인이에요";
type SetId = (typeof SETS)[number][0];
const WHY = { taken: "이미 쓰는 사람이 있어요", added: "Audest에 있는 도메인이에요", unknown: "확인하지 못했어요", available: "" };
const free = (c?: Check) => c?.status === "available" && c.priceKrw !== null;

/** 새 도메인 사기: 찾기 → 담기 → 기간. 여러 이름을 찾아 가며 담을 수 있다. 산 뒤의 관리는 /domains 에서 */
export function Buy({ prices }: { prices: [string, number, number][] }) {
  const router = useRouter(), first = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(first), [asked, setAsked] = useState(""), [res, setRes] = useState<Partial<Record<SetId, Check[] | "error">>>({}), [cart, setCart] = useState<Check[]>([]), [quote, setQuote] = useState<Plan[] | null>(null), [years, setYears] = useState(1), [busy, setBusy] = useState(false), turn = useRef(0);
  const search = async (text: string) => {
    const label = text.trim(); if (label.length < 2) return;
    const me = ++turn.current; setAsked(label); setRes({}); router.replace(`/domains/new?q=${encodeURIComponent(label)}`, { scroll: false });
    await Promise.all(SETS.map(async ([set]) => {
      const r = await api<{ results: Check[] }>(`/api/zones/search?set=${set}&q=${encodeURIComponent(label)}`).then((x) => x.results, (e) => { if (set === "main" && me === turn.current) toast.err(e); return "error" as const; });
      if (me !== turn.current) return; // 그 사이 다른 이름을 찾았다
      setRes((x) => ({ ...x, [set]: r })); const hit = set === "main" && r !== "error" ? r.find(free) : undefined; if (hit) setCart((c) => (c.length ? c : [hit]));
    }));
  };
  useEffect(() => { if (first) void search(first); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const has = (d: string) => cart.some((x) => x.domain === d), toggle = (c: Check) => { if (!has(c.domain) && cart.length >= MAX_DOMAINS) { toast.err(`한 번에 ${MAX_DOMAINS}개까지 살 수 있어요.`); return; } setCart(has(c.domain) ? cart.filter((x) => x.domain !== c.domain) : [...cart, c]); };
  const names = cart.map((c) => c.domain).join(",");
  // 할인과 마진은 서버가 계산한다. 화면은 받은 값만 보여 준다
  useEffect(() => { setQuote(null); if (!names) return; let on = true; api<{ plans: Plan[] }>("/api/zones/quote", { body: { domains: names.split(",") } }).then((x) => on && setQuote(x.plans), (e) => on && toast.err(e)); return () => { on = false; }; }, [names]);
  const plan = quote?.find((x) => x.years === years), more = nextCount(cart.length);
  const buy = async () => { setBusy(true); try { const r = await api<{ id: string }>("/api/orders", { body: { type: "DOMAIN", method: "GROBLE", payload: { domain: cart[0]!.domain, domains: cart.map((c) => c.domain), years } } }); window.location.href = `/orders/${r.id}`; } catch (e) { toast.err(e); setBusy(false); } };
  const main = res.main === "error" ? undefined : res.main, top = main?.[0];

  const bar = (
    <form role="search" className="flex items-center gap-2 rounded-2xl border border-white/15 bg-black/40 p-2 pl-5 shadow-[0_20px_60px_-30px_rgba(139,107,255,.8)] transition focus-within:border-accent" onSubmit={(e) => { e.preventDefault(); void search(q); }}>
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input autoFocus aria-label="찾을 이름" value={q} onChange={(e) => setQ(e.target.value)} placeholder="mybrand" maxLength={80} autoCapitalize="none" spellCheck={false} className="min-w-0 flex-1 bg-transparent py-2.5 text-lg font-semibold outline-none placeholder:font-normal placeholder:text-white/30" />
      <Button className="!rounded-xl !px-6 !py-3" disabled={q.trim().length < 2}>찾기</Button>
    </form>
  );

  if (!asked) return (
    <div className="mx-auto max-w-5xl">
      <div className="relative overflow-hidden rounded-[2rem] border border-line bg-[radial-gradient(90%_120%_at_85%_0%,rgba(139,107,255,.28),transparent_60%)] p-6 md:p-12">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/domains/buy.webp" alt="" className="pointer-events-none absolute -right-10 top-1/2 hidden h-[125%] -translate-y-1/2 opacity-90 lg:block" />
        <div className="relative max-w-xl"><h1 className="text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">어떤 이름을<br />갖고 싶나요?</h1><div className="mt-8">{bar}</div></div>
      </div>
      <div className="mb-3 mt-10 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">첫해 가격</h2><span className="text-sm text-[#a3e68c]">오래 사거나 여러 개 사면 할인돼요</span></div>
      <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{prices.map(([x, p, next]) => <li key={x} className="flex flex-wrap items-baseline justify-between gap-x-2 rounded-2xl border border-line bg-white/[0.02] px-5 py-4"><span className="text-xl font-extrabold text-[#b9a5ff]">.{x}</span><span className="ml-auto text-right text-sm tabular-nums">{krw(p)}{next !== p && <span className="block whitespace-nowrap text-xs text-muted">연장 {krw(next)}</span>}</span></li>)}</ul>
    </div>
  );

  const row = (c: Check) => {
    const ok = free(c), on = has(c.domain);
    return (
      <li key={c.domain}>
        <button type="button" disabled={!ok} aria-pressed={on} onClick={() => toggle(c)} className={cx("flex w-full items-center gap-4 rounded-2xl border px-4 py-3.5 text-left transition", on ? "border-accent bg-accent/15" : ok ? "border-line bg-white/[0.03] hover:border-white/30" : "cursor-default border-transparent opacity-45")}>
          <span aria-hidden="true" className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition", on ? "border-accent bg-accent" : "border-white/25", !ok && "invisible")}>{on && <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-white" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}</span>
          <Name d={c.domain} className="min-w-0 flex-1 text-lg" />
          {ok ? <span className="shrink-0 font-semibold tabular-nums">{krw(c.priceKrw!)}{c.renewKrw !== c.priceKrw && <span className="block text-right text-xs font-normal text-muted">연장 {krw(c.renewKrw!)}</span>}</span> : <span className="shrink-0 text-xs text-muted">{c.priceKrw === null && c.status === "unknown" ? NOSALE : WHY[c.status]}</span>}
        </button>
      </li>
    );
  };
  return (
    <div className="mx-auto max-w-6xl pb-48 lg:pb-0">
      {bar}
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-9">
          {!main ? res.main !== "error" && <div className="skeleton h-36 !rounded-3xl" /> : top && (
            <section className={cx("pop-in rounded-3xl border p-6 md:p-8", free(top) ? "border-ok/40 bg-[radial-gradient(80%_140%_at_0%_0%,rgba(110,231,160,.16),transparent)]" : "border-line bg-white/[0.02]")}>
              <div className={cx("text-sm font-bold", free(top) ? "text-ok" : "text-muted")}>{free(top) ? "살 수 있어요" : top.priceKrw === null && top.status === "unknown" ? NOSALE : WHY[top.status]}</div>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
                <Name d={top.domain} className="min-w-0 max-w-full text-3xl md:text-4xl" />
                {free(top) && <div className="flex items-center gap-4"><span className="text-xl font-extrabold tabular-nums">{krw(top.priceKrw!)}{top.renewKrw !== top.priceKrw && <span className="block text-right text-xs font-normal text-muted">연장 {krw(top.renewKrw!)}</span>}</span><Button variant={has(top.domain) ? "ghost" : "primary"} onClick={() => toggle(top)}>{has(top.domain) ? "빼기" : "담기"}</Button></div>}
              </div>
              {!free(top) && <p className="mt-2 text-sm text-muted">비슷한 이름을 아래에서 골라 보세요.</p>}
            </section>
          )}
          {SETS.map(([set, title]) => {
            const r = res[set], list = r === "error" ? [] : set === "main" ? r?.slice(1) : r;
            if (r && !list?.length) return null;
            return (
              <section key={set}><h2 className="mb-3 text-lg font-bold">{title}</h2>
                {!list ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div> : <ul className="stagger space-y-2">{[...list].sort((a, b) => Number(free(b)) - Number(free(a))).map(row)}</ul>}
              </section>
            );
          })}
        </div>

        <aside className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-[#0b0c14] p-4 shadow-[0_-20px_40px_rgba(0,0,0,.6)] lg:sticky lg:top-20 lg:rounded-3xl lg:border lg:bg-white/[0.03] lg:p-6 lg:shadow-none">
          {!cart.length ? <p className="py-2 text-center text-sm text-muted lg:py-10">살 이름을 담아 주세요.</p> : (
            <>
              <h2 className="hidden font-bold lg:block">담은 도메인 {cart.length}개</h2>
              <ul className="max-h-24 space-y-2 overflow-y-auto lg:mt-3 lg:max-h-60">{cart.map((c) => <li key={c.domain} className="flex items-center gap-3"><Name d={c.domain} className="min-w-0 flex-1" /><span className="shrink-0 text-sm tabular-nums text-muted">{krw(c.priceKrw!)}</span><button aria-label={`${c.domain} 빼기`} className="shrink-0 text-muted hover:text-white" onClick={() => toggle(c)}>✕</button></li>)}</ul>
              <div role="radiogroup" aria-label="기간" className="mt-3 grid grid-cols-4 gap-1.5 rounded-2xl bg-black/30 p-1.5 lg:mt-5">{[1, 2, 3, 5].map((y) => { const off = quote?.find((x) => x.years === y)?.pct; return <button key={y} type="button" role="radio" aria-checked={years === y} onClick={() => setYears(y)} className={cx("rounded-xl py-2 text-sm font-bold transition", years === y ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{y}년<span className={cx("block h-4 text-[11px] leading-4", years === y ? "text-[#2f7d32]" : "text-[#a3e68c]")}>{off ? `-${off}%` : ""}</span></button>; })}</div>
              {more && more[1] > (plan?.pct ?? 0) && <p className="mt-3 hidden rounded-xl bg-[#a3e68c]/10 px-3 py-2 text-center text-xs font-semibold text-[#a3e68c] lg:block">{more[0] - cart.length}개 더 담으면 {more[1]}% 할인돼요</p>}
              <div className="mt-3 flex items-center justify-between gap-4 lg:mt-5 lg:block lg:border-t lg:border-line lg:pt-5">
                <div aria-live="polite">
                  {plan?.label && <div className="hidden items-baseline justify-between text-sm text-[#a3e68c] lg:flex"><span>{plan.label}</span><span className="tabular-nums">-{krw(plan.list - plan.total)}</span></div>}
                  <div className="lg:mt-1 lg:flex lg:items-baseline lg:justify-between"><span className="hidden text-sm text-muted lg:inline">{years}년 합계</span><span>{plan?.label && <s className="mr-2 text-sm tabular-nums text-muted">{krw(plan.list)}</s>}<span className="text-2xl font-extrabold tabular-nums">{plan ? krw(plan.total) : <span className="skeleton inline-block h-7 w-24 !rounded-lg align-middle" />}</span></span></div>
                </div>
                <Button className="!py-3 lg:mt-4 lg:w-full" loading={busy} disabled={!plan} onClick={() => void buy()}>결제하기</Button>
              </div>
              <p className="mt-3 hidden text-xs text-muted lg:block">부가세가 들어 있어요. 지금 연장하면 1년에 {krw(cart.reduce((a, c) => a + (c.renewKrw ?? 0), 0))}이에요.</p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
