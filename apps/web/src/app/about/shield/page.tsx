import { StartText } from "@/components/StartText";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { FullPage } from "@/components/FullPage";
import { COMPANY_LINE } from "@/lib/company";
import { LEGAL_DOCS } from "@/lib/legal";

export const metadata = {
  title: "Audefend · 서버 공격 차단",
  description: "서버를 멈추게 하는 공격, 가짜 접속, 해외 공격을 자동으로 막아요. 모든 Audest 서버에 추가 요금 없이 들어 있어요.",
};

const GREEN = "#6ee7a0";
const PAGES = ["시작", "봇 차단", "나라 차단", "자동 방어", "모든 서버", "지금 시작"];
const mask = "[mask-image:radial-gradient(closest-side,#000_72%,transparent)]";

const ROWS: { img: string; title: React.ReactNode; body: string; points: string[] }[] = [
  {
    img: "/img/shield/gate.webp",
    title: <>진짜 플레이어만<br />들어와요.</>,
    body: "봇이 몰려와도 서버는 멀쩡해요.",
    points: ["가짜 접속을 자동으로 막아요", "새로고침 공격을 막아요", "반복하는 사람은 차단해요"],
  },
  {
    img: "/img/shield/globe.webp",
    title: <>원하는 곳만<br />열어 두세요.</>,
    body: "버튼 몇 번으로 정해요.",
    points: ["170개 넘는 나라를 고를 수 있어요", "지역을 통째로 막을 수 있어요", "한 사람만 막을 수도 있어요"],
  },
];

const STEPS = [
  { n: "01", when: "평소", state: "보호 중", tone: "border-white/10", text: "기본 방어는 항상 켜져 있어요." },
  { n: "02", when: "공격이 오면", state: "공격 방어 중", tone: "border-[#f87171]/50 bg-[#f87171]/[0.05]", text: "알아채는 즉시 방어를 높여요." },
  { n: "03", when: "잠잠해지면", state: "보호 중", tone: "border-[#6ee7a0]/40 bg-[#6ee7a0]/[0.04]", text: "저절로 원래대로 돌아와요." },
];

const KINDS = [
  { name: "마인크래프트", head: "봇 공격을 막아요" },
  { name: "게임 서버", head: "렉 없이 계속해요" },
  { name: "웹사이트", head: "해킹 시도를 막아요" },
  { name: "디스코드 봇", head: "24시간 지켜요" },
];

function Cta({ main = "무료로 시작" }: { main?: string }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-3 md:mt-10">
      <Link href="/register" className="rounded-full bg-white px-8 py-3.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-0.5 hover:bg-white/90"><StartText>{main}</StartText></Link>
    </div>
  );
}

export default function ShieldLanding() {
  return (
    <Shell bare dark stars>
      <FullPage labels={PAGES}>
        {/* 시작 */}
        <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(45%_50%_at_50%_55%,rgba(139,92,246,.22),transparent)]" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-4 md:gap-10 px-5 py-4 md:py-12 lg:grid-cols-[1.05fr_1fr]">
            <div className="fade-up text-center lg:text-left">
              <h1 className="fp-h-xl font-extrabold tracking-tight">
                <span className="text-grad block">공격은 막고</span>
                <span className="text-grad-accent block">게임은 계속돼요.</span>
              </h1>
              <p className="mt-4 whitespace-nowrap fp-lead text-muted md:mt-7">모든 서버에 기본으로 들어 있어요.</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3 md:mt-9 lg:justify-start">
                <Link href="/order?mode=free&line=MINECRAFT" className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#05060a] transition hover:-translate-y-0.5 hover:bg-white/90">무료 서버로 써보기</Link>
              </div>
              <div className="mx-auto mt-6 grid max-w-lg grid-cols-4 gap-3 text-center md:mt-12 md:gap-4 lg:mx-0 lg:text-left">
                {[["0원", "추가 요금"], ["24시간", "항상 켜짐"], ["자동", "공격 감지"], ["100%", "기본 포함"]].map(([a, b]) => (
                  <div key={b}><div className="text-xl font-extrabold sm:text-2xl">{a}</div><div className="mt-1 text-xs text-muted">{b}</div></div>
                ))}
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" decoding="async" src="/img/shield/hero.webp" alt="보호막에 둘러싸인 서버" className={`fade-up float-slow mx-auto h-[28svh] w-auto md:h-auto md:w-full md:max-w-[520px] ${mask}`} />
          </div>
        </section>

        {/* 봇 차단 · 나라 차단 */}
        {ROWS.map((r, i) => (
          <section key={r.img} className="relative overflow-hidden">
            <div className={`relative mx-auto grid max-w-7xl items-center gap-4 px-5 py-3 md:gap-12 md:py-12 lg:grid-cols-2 ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async" src={r.img} alt="" className={`reveal mx-auto h-[26svh] w-auto md:h-auto md:w-full md:max-w-[480px] ${mask}`} />
              <div className="reveal">
                <h2 className="fp-h font-extrabold tracking-tight">{r.title}</h2>
                <p className="mt-3 max-w-lg fp-lead text-muted md:mt-6">{r.body}</p>
                <ul className="mt-4 space-y-2 text-base text-white/80 md:mt-8 md:space-y-4 md:text-lg">
                  {r.points.map((p) => <li key={p} className="flex gap-3"><span style={{ color: GREEN }}>✓</span>{p}</li>)}
                </ul>
              </div>
            </div>
          </section>
        ))}

        {/* 자동 방어 */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_0%,rgba(248,113,113,.10),transparent)]" />
          <div className="relative mx-auto max-w-6xl px-5 py-3 text-center md:py-12">
            <h2 className="reveal fp-h font-extrabold tracking-tight">공격이 오면<br /><span className="text-grad-accent">방어를 알아서 높여요.</span></h2>
            <div className="reveal mx-auto mt-5 grid gap-2.5 text-left md:mt-12 md:grid-cols-3 md:gap-4">
              {STEPS.map((x, k) => (
                <div key={x.n} className={`relative rounded-3xl border bg-white/[0.03] p-4 md:p-7 ${x.tone}`}>
                  <div className="flex items-center justify-between text-xs text-muted"><span>{x.n} · {x.when}</span>{k < 2 && <span className="hidden text-white/30 md:inline">→</span>}</div>
                  <div className={`mt-1 text-xl font-extrabold md:mt-3 md:text-2xl ${k === 1 ? "text-[#f87171]" : k === 2 ? "text-[#6ee7a0]" : ""}`}>{x.state}</div>
                  <p className="mt-1 text-sm leading-relaxed text-muted md:mt-3">{x.text}</p>
                </div>
              ))}
            </div>
            <div className="reveal"><Cta main="지금 무료로 지키기" /></div>
          </div>
        </section>

        {/* 모든 서버 */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_100%,rgba(139,92,246,.14),transparent)]" />
          <div className="relative mx-auto max-w-7xl px-5 py-3 text-center md:py-12">
            <h2 className="reveal fp-h font-extrabold tracking-tight">어떤 서버든<br /><span className="text-grad-accent">똑같이 지켜요.</span></h2>
            <p className="reveal mx-auto mt-3 max-w-2xl fp-lead text-muted md:mt-6">따로 설정하지 않아도 돼요.</p>
            <div className="mt-5 grid grid-cols-2 gap-2.5 text-left md:mt-12 md:gap-4 lg:grid-cols-4">
              {KINDS.map((k) => (
                <div key={k.name} className="reveal rounded-3xl border border-white/10 bg-white/[0.03] p-4 transition hover:-translate-y-1 hover:border-accent/50 md:p-7">
                  <ShieldIcon className="h-6 w-6 text-accent md:h-7 md:w-7" />
                  <div className="mt-2 text-sm text-muted md:mt-5">{k.name}</div>
                  <h3 className="mt-1 text-base font-bold md:text-xl">{k.head}</h3>
                </div>
              ))}
            </div>
            <div className="reveal"><Cta /></div>
          </div>
        </section>

        {/* 지금 시작 */}
        <section className="relative min-h-[80vh] overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(45%_60%_at_50%_100%,rgba(139,92,246,.25),transparent)]" />
          <div className="relative mx-auto max-w-4xl px-5 py-16 text-center">
            <h2 className="reveal fp-h-xl font-extrabold tracking-tight"><span className="text-grad">지금 바로 지키세요.</span></h2>
            <Link href="/register" className="reveal mt-10 inline-block rounded-full bg-white px-12 py-5 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5"><StartText>무료로 시작</StartText></Link>
            <div className="mt-16 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-white/40"><Link href="/faq">자주 묻는 질문</Link><Link href="/docs">사용 가이드</Link><Link href="/support">고객지원</Link>{LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>)}<span>© {new Date().getFullYear()} 버내호스팅</span></div>
            <p className="mt-4 text-xs text-white/40">{COMPANY_LINE}</p>
          </div>
        </section>
      </FullPage>
    </Shell>
  );
}

function ShieldIcon({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" /></svg>;
}
