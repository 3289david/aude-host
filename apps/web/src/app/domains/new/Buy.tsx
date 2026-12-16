"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, krw } from "@/lib/api";
import { Button, Select, useApi, toast, cx } from "@/components/ui";
import { Name } from "../Tile";

type Check = { domain: string; status: "available" | "taken" | "unknown" | "added"; priceKrw: number | null };
const SETS = [["main", "가장 많이 써요"], ["ideas", "이런 이름은 어때요"], ["tech", "개발과 게임"], ["shop", "가게와 저렴한 도메인"]] as const;
type SetId = (typeof SETS)[number][0];
const WHY = { taken: "이미 쓰는 사람이 있어요", added: "Audest에 있는 도메인이에요", unknown: "확인하지 못했어요", available: "" };
const free = (c?: Check) => c?.status === "available" && c.priceKrw !== null;

/** 새 도메인 사기: 찾기 → 고르기 → 기간. 산 뒤의 관리는 /domains 에서 */
export function Buy({ prices }: { prices: [string, number][] }) {
  const router = useRouter(), first = useSearchParams().get("q") ?? "", wss = useApi<{ id: string; name: string }[]>("/api/workspaces");
  const [q, setQ] = useState(first), [asked, setAsked] = useState(""), [res, setRes] = useState<Partial<Record<SetId, Check[] | "error">>>({}), [pick, setPick] = useState<Check | null>(null), [years, setYears] = useState(1), [ws, setWs] = useState(""), [busy, setBusy] = useState(false), turn = useRef(0);
  const search = async (text: string) => {
    const label = text.trim(); if (label.length < 2) return;
    const me = ++turn.current; setAsked(label); setRes({}); setPick(null); router.replace(`/domains/new?q=${encodeURIComponent(label)}`, { scroll: false });
    await Promise.all(SETS.map(async ([set]) => {
      const r = await api<{ results: Check[] }>(`/api/zones/search?set=${set}&q=${encodeURIComponent(label)}`).then((x) => x.results, (e) => { if (set === "main" && me === turn.current) toast.err(e); return "error" as const; });
      if (me !== turn.current) return; // 그 사이 다른 이름을 찾았다
      setRes((x) => ({ ...x, [set]: r })); if (set === "main" && r !== "error") setPick((p) => p ?? r.find(free) ?? null);
    }));
  };
  useEffect(() => { if (first) void search(first); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const buy = async () => { setBusy(true); try { const r = await api<{ id: string }>("/api/orders", { body: { type: "DOMAIN", method: "GROBLE", payload: { domain: pick!.domain, years, workspaceId: ws || undefined } } }); window.location.href = `/orders/${r.id}`; } catch (e) { toast.err(e); setBusy(false); } };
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
        <img src="/img/landing/domain.webp" alt="" className="pointer-events-none absolute -right-10 top-1/2 hidden h-[125%] -translate-y-1/2 opacity-90 [mask-image:radial-gradient(closest-side,#000_60%,transparent)] lg:block" />
        <div className="relative max-w-xl"><h1 className="text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">어떤 이름을<br />갖고 싶나요?</h1><div className="mt-8">{bar}</div></div>
      </div>
      <h2 className="mb-3 mt-10 text-lg font-bold">1년 가격</h2>
      <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{prices.map(([x, p]) => <li key={x} className="flex items-baseline justify-between rounded-2xl border border-line bg-white/[0.02] px-5 py-4"><span className="text-xl font-extrabold text-[#b9a5ff]">.{x}</span><span className="text-sm tabular-nums text-muted">{krw(p)}</span></li>)}</ul>
    </div>
  );

  const row = (c: Check) => {
    const ok = free(c), on = pick?.domain === c.domain;
    return (
      <li key={c.domain}>
        <button type="button" disabled={!ok} aria-pressed={on} onClick={() => setPick(c)} className={cx("flex w-full items-center gap-4 rounded-2xl border px-4 py-3.5 text-left transition", on ? "border-accent bg-accent/15" : ok ? "border-line bg-white/[0.03] hover:border-white/30" : "cursor-default border-transparent opacity-45")}>
          <span aria-hidden="true" className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition", on ? "border-accent bg-accent" : "border-white/25", !ok && "invisible")}>{on && <i className="h-1.5 w-1.5 rounded-full bg-white" />}</span>
          <Name d={c.domain} className="min-w-0 flex-1 text-lg" />
          {ok ? <span className="shrink-0 font-semibold tabular-nums">{krw(c.priceKrw!)}<span className="text-xs font-normal text-muted"> / 년</span></span> : <span className="shrink-0 text-xs text-muted">{WHY[c.status]}</span>}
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
              <div className={cx("text-sm font-bold", free(top) ? "text-ok" : "text-muted")}>{free(top) ? "살 수 있어요" : WHY[top.status]}</div>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
                <Name d={top.domain} className="min-w-0 max-w-full text-3xl md:text-4xl" />
                {free(top) && <div className="flex items-center gap-4"><span className="text-xl font-extrabold tabular-nums">{krw(top.priceKrw!)}</span>{pick?.domain !== top.domain && <Button onClick={() => setPick(top)}>고르기</Button>}</div>}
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
          {!pick ? <p className="py-2 text-center text-sm text-muted lg:py-10">살 이름을 골라 주세요.</p> : (
            <>
              <div className="hidden text-sm text-muted lg:block">고른 도메인</div>
              <Name d={pick.domain} className="block text-lg lg:mt-1 lg:text-2xl" />
              <div role="radiogroup" aria-label="기간" className="mt-3 grid grid-cols-4 gap-1.5 rounded-2xl bg-black/30 p-1.5 lg:mt-5">{[1, 2, 3, 5].map((y) => <button key={y} type="button" role="radio" aria-checked={years === y} onClick={() => setYears(y)} className={cx("rounded-xl py-2 text-sm font-bold transition", years === y ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{y}년</button>)}</div>
              {(wss.data ?? []).length > 0 && <div className="mt-3 hidden lg:block"><Select aria-label="넣을 곳" value={ws} onChange={(e) => setWs(e.target.value)}><option value="">내 개인 도메인</option>{wss.data!.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></div>}
              <ul className="mt-5 hidden space-y-2 text-sm text-muted lg:block">{["DNS, HTTPS, 공격 막기", "내 도메인 메일함", "연장할 때도 같은 가격"].map((x) => <li key={x} className="flex gap-2"><span className="text-ok">✓</span>{x}</li>)}</ul>
              <div className="mt-3 flex items-center justify-between gap-4 lg:mt-5 lg:block lg:border-t lg:border-line lg:pt-5">
                <div className="lg:flex lg:items-baseline lg:justify-between"><span className="hidden text-sm text-muted lg:inline">{krw(pick.priceKrw!)} × {years}년</span><span className="text-2xl font-extrabold tabular-nums">{krw(pick.priceKrw! * years)}</span></div>
                <Button className="!py-3 lg:mt-4 lg:w-full" loading={busy} onClick={() => void buy()}>결제하기</Button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
