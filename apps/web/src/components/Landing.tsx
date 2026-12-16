import type { ReactNode } from "react";

/** 서비스 소개 페이지의 조각들. 글은 짧게, 실제 화면과 같은 모양을 옆에 보여 준다 */
export const solid = "rounded-full bg-white px-7 py-3.5 font-bold text-[#05060a] transition hover:-translate-y-0.5";
export const line = "rounded-full border border-white/20 px-7 py-3.5 font-semibold transition hover:bg-white/10";

export function LandHero({ title, accent, text, img, children }: { title: ReactNode; accent: ReactNode; text: string; img: string; children: ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-white/5">
      <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_75%_45%,rgba(139,92,246,.28),transparent)]" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-6 px-5 py-14 md:py-24 lg:grid-cols-[1.15fr_1fr]">
        <div className="fade-up min-w-0">
          <h1 className="text-[clamp(2.6rem,6vw,4.6rem)] font-extrabold leading-[1.08] tracking-tight"><span className="text-grad block">{title}</span><span className="text-grad-accent block">{accent}</span></h1>
          <p className="mt-5 text-lg text-white/75 md:text-xl">{text}</p>
          <div className="mt-8">{children}</div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img} alt="" className="fade-up float-slow order-first mx-auto w-full max-w-[220px] [mask-image:radial-gradient(closest-side,#000_66%,transparent)] md:max-w-sm lg:order-none lg:max-w-[480px]" />
      </div>
    </section>
  );
}

/** 한쪽에 글, 한쪽에 화면 */
export function Split({ id, title, text, points, flip, children }: { id?: string; title: ReactNode; text?: string; points?: string[]; flip?: boolean; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto grid max-w-6xl scroll-mt-20 items-center gap-8 px-5 py-14 md:py-20 lg:grid-cols-2 lg:gap-16">
      <div className={`reveal min-w-0 ${flip ? "lg:order-2" : ""}`}>
        <h2 className="text-3xl font-extrabold leading-tight tracking-tight md:text-[2.6rem]">{title}</h2>
        {text && <p className="mt-4 text-lg text-muted">{text}</p>}
        {points && <ul className="mt-6 space-y-3">{points.map((p) => <li key={p} className="flex gap-3 text-white/85"><span className="text-[#6ee7a0]">✓</span>{p}</li>)}</ul>}
      </div>
      <div className="reveal min-w-0">{children}</div>
    </section>
  );
}

/** 화면처럼 보이는 창 */
export function Window({ title, children, flush }: { title: string; children: ReactNode; flush?: boolean }) {
  return (
    <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#0b0c14] shadow-[0_40px_100px_-40px_rgba(139,107,255,.55)]">
      <div className="flex items-center gap-1.5 border-b border-white/10 px-5 py-3"><i className="h-2.5 w-2.5 rounded-full bg-white/15" /><i className="h-2.5 w-2.5 rounded-full bg-white/15" /><i className="h-2.5 w-2.5 rounded-full bg-white/15" /><span className="ml-3 truncate text-xs text-muted">{title}</span></div>
      <div className={flush ? "" : "p-5 md:p-6"}>{children}</div>
    </div>
  );
}
export const Code = ({ title, children }: { title: string; children: string }) => <Window title={title} flush><pre className="overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-white/85 md:p-6">{children}</pre></Window>;
export const Pill = ({ tone = "muted", children }: { tone?: "ok" | "bad" | "warn" | "brand" | "muted"; children: ReactNode }) => <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${{ ok: "bg-ok/15 text-ok", bad: "bg-bad/15 text-bad", warn: "bg-warn/15 text-warn", brand: "bg-accent/20 text-[#c4b5fd]", muted: "bg-white/10 text-white/70" }[tone]}`}>{children}</span>;

export function Grid({ id, title, items }: { id?: string; title: string; items: [title: string, text: string, tag?: string][] }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-20 px-5 py-14 md:py-20">
      <h2 className="reveal text-center text-3xl font-extrabold tracking-tight md:text-[2.6rem]">{title}</h2>
      <div className="mt-10 grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([t, d, tag]) => <div key={t} className="bg-[#07080d] p-6 transition hover:bg-[#0d0f18] md:p-7"><div className="flex items-center justify-between gap-3"><h3 className="text-lg font-bold">{t}</h3>{tag && <Pill tone="brand">{tag}</Pill>}</div><p className="mt-1.5 text-muted">{d}</p></div>)}
      </div>
    </section>
  );
}

export function Steps({ id, title, items }: { id?: string; title: string; items: [title: string, text: string, img?: string][] }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-20 px-5 py-14 md:py-20">
      <h2 className="reveal text-center text-3xl font-extrabold tracking-tight md:text-[2.6rem]">{title}</h2>
      <ol className="mt-10 grid gap-8 md:grid-cols-3">{items.map(([t, d, img], i) => <li key={t} className="reveal relative">{/* eslint-disable-next-line @next/next/no-img-element */}{img && <img loading="lazy" decoding="async" src={img} alt="" className="mb-5 aspect-[4/3] w-full rounded-3xl border border-white/10 object-cover" />}<span className="text-6xl font-black text-accent/30">{i + 1}</span><h3 className="mt-2 text-xl font-bold">{t}</h3><p className="mt-1.5 text-muted">{d}</p></li>)}</ol>
    </section>
  );
}

export function Faq({ items }: { items: [string, string][] }) {
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-14 md:py-20">
      <h2 className="reveal text-center text-3xl font-extrabold tracking-tight md:text-[2.6rem]">자주 묻는 질문</h2>
      <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
        {items.map(([q, a]) => <details key={q} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold [&::-webkit-details-marker]:hidden">{q}<span aria-hidden="true" className="text-2xl font-light text-muted transition group-open:rotate-45">+</span></summary><p className="mt-3 leading-relaxed text-muted">{a}</p></details>)}
      </div>
    </section>
  );
}

export function LandEnd({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="relative overflow-hidden border-t border-white/5">
      <div className="absolute inset-0 bg-[radial-gradient(50%_90%_at_50%_100%,rgba(139,92,246,.3),transparent)]" />
      <div className="relative mx-auto max-w-4xl px-5 py-20 text-center md:py-28"><h2 className="reveal text-4xl font-extrabold tracking-tight md:text-6xl"><span className="text-grad">{title}</span></h2><div className="mt-9 flex flex-wrap justify-center gap-3">{children}</div></div>
    </section>
  );
}
