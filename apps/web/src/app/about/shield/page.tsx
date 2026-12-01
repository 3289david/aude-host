import Link from "next/link";
import { Shell } from "@/components/Shell";
import { COMPANY_LINE } from "@/lib/company";

export const metadata = {
  title: "Aude Shield · 서버 공격 차단",
  description: "서버를 멈추게 하는 공격, 가짜 접속, 해외 공격을 자동으로 막아요. 모든 Aude 서버에 추가 요금 없이 기본 포함.",
};

const GREEN = "#6ee7a0";

const ROWS: { img: string; tag: string; title: React.ReactNode; body: string; points: string[] }[] = [
  {
    img: "/img/shield/gate.webp", tag: "봇 차단",
    title: <>진짜 플레이어만<br />들어와요.</>,
    body: "봇 수백 개가 한꺼번에 몰려와도 서버는 멀쩡해요. 사람은 평소처럼 바로 접속합니다.",
    points: ["가짜 접속 · 봇 폭주 자동 차단", "서버 목록을 마구 새로고침하는 공격 차단", "계속 공격하는 사람은 알아서 차단"],
  },
  {
    img: "/img/shield/globe.webp", tag: "나라 · 지역 차단",
    title: <>원하는 곳만<br />열어 두세요.</>,
    body: "나라 하나, 대륙 전체, 또는 한국에서만. 버튼 몇 번이면 끝나요.",
    points: ["170개 넘는 나라를 지역별로", "아시아 · 유럽처럼 지역 통째로 막기", "특정 사람만 따로 막기도 가능"],
  },
];

export default function ShieldLanding() {
  return (
    <Shell bare dark stars>
      {/* 히어로 */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(45%_50%_at_50%_55%,rgba(139,92,246,.22),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 pb-16 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div className="fade-up text-center lg:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-sm font-semibold text-white">
              <ShieldIcon className="h-4 w-4 text-accent" />Aude Shield
            </div>
            <h1 className="mt-6 fp-h-xl font-extrabold tracking-tight">
              <span className="text-grad block">공격은 막고,</span>
              <span className="text-grad-accent block">플레이는 그대로.</span>
            </h1>
            <p className="mx-auto mt-7 max-w-xl fp-lead leading-relaxed text-muted lg:mx-0">서버를 멈추게 하는 공격부터 가짜 접속까지, 알아서 막아요. 모든 Aude 서버에 기본으로 들어 있어요.</p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <Link href="/order?mode=free&line=MINECRAFT" className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#05060a] transition hover:-translate-y-0.5 hover:bg-white/90">무료 서버로 써보기</Link>
              <Link href="/#plans" className="rounded-full border border-white/20 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">요금 보기</Link>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/shield/hero.webp" alt="보호막에 둘러싸인 서버" className="fade-up float-slow mx-auto w-full max-w-[560px] [mask-image:radial-gradient(closest-side,#000_72%,transparent)]" />
        </div>
      </section>

      {/* 숫자 */}
      <section className="border-y border-white/5 bg-white/[0.015]">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-y-8 px-5 py-12 text-center md:grid-cols-4 md:divide-x md:divide-white/10">
          {[["0원", "추가 요금"], ["24시간", "항상 켜짐"], ["자동", "공격 감지"], ["모든 서버", "기본 포함"]].map(([a, b]) => (
            <div key={b} className="reveal px-3"><div className="text-[clamp(1.6rem,3vw,2.6rem)] font-extrabold">{a}</div><div className="mt-1 text-sm text-muted">{b}</div></div>
          ))}
        </div>
      </section>

      {/* 기능 줄 */}
      {ROWS.map((r, i) => (
        <section key={r.tag} className="relative overflow-hidden">
          <div className={`relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 lg:grid-cols-2 ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.img} alt="" className="reveal mx-auto w-full max-w-[520px] [mask-image:radial-gradient(closest-side,#000_72%,transparent)]" />
            <div className="reveal">
              <span className="rounded-full px-3 py-1 text-xs font-bold text-[#05060a]" style={{ background: GREEN }}>{r.tag}</span>
              <h2 className="mt-6 fp-h font-extrabold tracking-tight">{r.title}</h2>
              <p className="mt-6 max-w-lg fp-lead text-muted">{r.body}</p>
              <ul className="mt-8 space-y-4 text-lg text-white/80">
                {r.points.map((p) => <li key={p} className="flex gap-3"><span style={{ color: GREEN }}>✓</span>{p}</li>)}
              </ul>
            </div>
          </div>
        </section>
      ))}

      {/* 자동 공격 모드 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_0%,rgba(248,113,113,.10),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-20 text-center">
          <h2 className="reveal fp-h font-extrabold tracking-tight">공격이 오면,<br /><span className="text-grad-accent">알아서 더 단단하게.</span></h2>
          <p className="reveal mx-auto mt-6 max-w-2xl fp-lead text-muted">큰 공격이 들어오면 방어를 스스로 높이고, 잠잠해지면 원래대로 돌아와요. 밤에 자고 있어도 괜찮아요.</p>
          <div className="reveal mx-auto mt-12 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
            {[["평소", "보호 중", "border-white/10 text-white/70"], ["공격 감지", "공격 방어 중", "border-[#f87171]/50 text-[#f87171]"], ["공격 끝", "보호 중", "border-white/10 text-white/70"]].map(([a, b, c], k) => (
              <div key={k} className={`rounded-2xl border bg-white/[0.03] p-5 ${c}`}>
                <div className="text-xs text-muted">{String(k + 1).padStart(2, "0")} · {a}</div>
                <div className="mt-2 text-lg font-bold">{b}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 모든 서버 */}
      <section className="border-t border-white/5">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="reveal text-center fp-h font-extrabold tracking-tight">무엇을 올려도<br />같이 지켜요.</h2>
          <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["마인크래프트", "봇 접속 · 접속 폭주 차단"],
              ["게임 서버", "몰려드는 공격 차단"],
              ["웹사이트", "해킹 시도 차단, 진짜 서버 위치는 숨김"],
              ["디스코드 봇", "낯선 접속은 처음부터 막아요"],
            ].map(([a, b]) => (
              <div key={a} className="reveal rounded-3xl border border-white/10 bg-white/[0.03] p-7">
                <ShieldIcon className="h-7 w-7 text-accent" />
                <h3 className="mt-5 text-xl font-bold">{a}</h3>
                <p className="mt-2 text-sm text-muted">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 마지막 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(45%_60%_at_50%_100%,rgba(139,92,246,.25),transparent)]" />
        <div className="relative mx-auto max-w-4xl px-5 py-24 text-center">
          <h2 className="reveal fp-h-xl font-extrabold tracking-tight"><span className="text-grad">지금 바로 지키세요.</span></h2>
          <p className="reveal mt-6 fp-lead text-white/60">서버를 만들면 Shield 는 이미 켜져 있어요.</p>
          <Link href="/register" className="reveal mt-10 inline-block rounded-full bg-white px-12 py-5 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5">무료로 시작</Link>
          <div className="mt-16 flex flex-wrap justify-center gap-5 text-xs text-white/40"><Link href="/legal/terms">이용약관</Link><Link href="/legal/privacy">개인정보처리방침</Link><span>© 2026 Aude Host</span></div>
          <p className="mt-4 text-xs text-white/40">{COMPANY_LINE}</p>
        </div>
      </section>
    </Shell>
  );
}

function ShieldIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" /></svg>;
}
