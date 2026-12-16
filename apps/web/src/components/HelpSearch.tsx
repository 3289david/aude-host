"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FAQ, DOCS, DOC_CATS } from "@/lib/help";

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** 질문 하나: 눌러서 펼치기 */
export function FaqItem({ q, a, open: initial = false }: { q: string; a: string; open?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="border-b border-line last:border-b-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold transition hover:bg-white/[0.03]">
        <span>{q}</span>
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[0.06] text-muted transition ${open ? "rotate-45 bg-accent/25 text-white" : ""}`}>+</span>
      </button>
      <div className={`grid transition-all duration-300 ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="overflow-hidden" aria-hidden={!open}><p className="px-5 pb-5 leading-7 text-muted">{a}</p></div>
      </div>
    </div>
  );
}

/** FAQ 페이지: 검색 + 분류 + 펼치기 */
export function FaqBrowser() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const groups = useMemo(() => {
    const n = norm(q);
    return FAQ.filter((g) => cat === "all" || g.id === cat)
      .map((g) => ({ ...g, items: g.items.filter((i) => !n || norm(i.q + i.a).includes(n)) }))
      .filter((g) => g.items.length);
  }, [q, cat]);
  const docHits = useMemo(() => { const n = norm(q); return n ? DOCS.filter((d) => norm(d.title + d.desc).includes(n)).slice(0, 4) : []; }, [q]);

  return (
    <div className="mx-auto max-w-3xl">
      <SearchBox value={q} onChange={setQ} placeholder="궁금한 걸 적어 보세요 (예: 백업, 환불, 모드팩)" />
      <div className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
        {[{ id: "all", name: "전체" }, ...FAQ].map((g) => (
          <button key={g.id} type="button" onClick={() => setCat(g.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${cat === g.id ? "bg-white text-[#05060a]" : "bg-white/[0.06] text-muted hover:text-white"}`}>{g.name}</button>
        ))}
      </div>

      {docHits.length > 0 && (
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          {docHits.map((d) => <Link key={d.slug} href={`/docs/${d.slug}`} className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm transition hover:border-accent"><span className="text-xs font-bold text-accent">가이드</span><div className="font-semibold">{d.title}</div></Link>)}
        </div>
      )}

      <div className="mt-8 space-y-8">
        {groups.map((g) => (
          <section key={g.id}>
            <h2 className="mb-3 text-lg font-extrabold">{g.name}</h2>
            <div className="overflow-hidden rounded-2xl border border-line bg-white/[0.03]">
              {g.items.map((i) => <FaqItem key={`${i.q}${!!q}`} q={i.q} a={i.a} open={!!q} />)}
            </div>
          </section>
        ))}
        {groups.length === 0 && <NoResult />}
      </div>
    </div>
  );
}

/** 가이드 목록: 검색 + 분류별 카드 */
export function DocsBrowser() {
  const [q, setQ] = useState("");
  const n = norm(q);
  const hits = n ? DOCS.filter((d) => norm(d.title + d.desc + d.body).includes(n)) : null;
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mx-auto max-w-2xl"><SearchBox value={q} onChange={setQ} placeholder="가이드 찾기 (예: 플러그인, SFTP, 봇)" /></div>

      {hits ? (
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {hits.map((d) => <DocCard key={d.slug} d={d} />)}
          {hits.length === 0 && <div className="sm:col-span-2"><NoResult /></div>}
        </div>
      ) : (<>
        {/* 분류 바로가기 */}
        <div className="mt-8 grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-9">
          {DOC_CATS.map((c) => (
            <a key={c.id} href={`#${c.id}`} className="group overflow-hidden rounded-2xl border border-line bg-white/[0.03] text-center transition hover:-translate-y-0.5 hover:border-accent/60">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async" src={c.img} alt="" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" />
              <div className="truncate px-1 py-2.5 text-xs font-bold sm:text-sm lg:text-xs xl:text-sm">{c.name}</div>
            </a>
          ))}
        </div>
        <div className="mt-12 space-y-12">
          {DOC_CATS.map((c) => (
            <section key={c.id} id={c.id} className="scroll-mt-24">
              <h2 className="mb-4 text-xl font-extrabold">{c.name}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {DOCS.filter((d) => d.cat === c.id).map((d) => <DocCard key={d.slug} d={d} />)}
              </div>
            </section>
          ))}
        </div>
      </>)}
    </div>
  );
}

function DocCard({ d }: { d: (typeof DOCS)[number] }) {
  return (
    <Link href={`/docs/${d.slug}`} className="group flex items-center justify-between gap-4 rounded-2xl border border-line bg-white/[0.03] px-5 py-4 transition hover:-translate-y-0.5 hover:border-accent/60">
      <div className="min-w-0">
        <div className="font-bold">{d.title}</div>
        <div className="mt-0.5 truncate text-sm text-muted">{d.desc} · {d.minutes}분</div>
      </div>
      <span className="shrink-0 text-muted transition group-hover:translate-x-1 group-hover:text-accent">→</span>
    </Link>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" aria-label="찾기" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full rounded-full border border-line bg-white/[0.04] py-4 pl-13 pr-5 text-base outline-none transition placeholder:text-muted focus:border-accent" style={{ paddingLeft: "3.25rem" }} />
    </div>
  );
}

function NoResult() {
  return (
    <div className="rounded-2xl border border-line bg-white/[0.03] px-5 py-10 text-center">
      <p className="text-muted">찾는 답이 없어요.</p>
      <a href="/support" className="mt-4 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a]">상담원에게 물어보기</a>
    </div>
  );
}

