import Link from "next/link";
import { Shell } from "@/components/Shell";
import { FullPage } from "@/components/FullPage";
import { COMPANY_LINE } from "@/lib/company";

export const metadata = {
  title: "Aude Shield · 서버 공격 차단",
  description: "서버를 멈추게 하는 공격, 가짜 접속, 해외 공격을 자동으로 막아요. 모든 Aude 서버에 추가 요금 없이 기본 포함.",
};

const GREEN = "#6ee7a0";
const PAGES = ["시작", "봇 차단", "나라 차단", "자동 방어", "모든 서버", "지금 시작"];
const mask = "[mask-image:radial-gradient(closest-side,#000_72%,transparent)]";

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

const STEPS = [
  { n: "01", when: "평소", state: "보호 중", tone: "border-white/10", text: "기본 방어가 항상 켜져 있어요. 진짜 사람은 아무것도 느끼지 못하고 그대로 들어와요." },
  { n: "02", when: "공격이 오면", state: "공격 방어 중", tone: "border-[#f87171]/50 bg-[#f87171]/[0.05]", text: "몰려드는 접속을 바로 알아채고 방어를 스스로 높여요. 계속 공격하는 곳은 알아서 차단돼요." },
  { n: "03", when: "잠잠해지면", state: "보호 중", tone: "border-[#6ee7a0]/40 bg-[#6ee7a0]/[0.04]", text: "공격이 끝나면 저절로 원래대로 돌아와요. 무엇을 막았는지는 기록으로 남아요." },
];

const KINDS = [
  { name: "마인크래프트", head: "봇 테러 걱정 끝", points: ["가짜 접속 · 봇 폭주 차단", "서버 목록 새로고침 공격 차단", "PC · 모바일 접속 모두 보호"] },
  { name: "게임 서버", head: "렉 없이 계속 플레이", points: ["몰려드는 공격 자동 차단", "진짜 플레이어는 그대로 접속", "공격 중에도 서버는 켜진 채로"] },
  { name: "웹사이트", head: "해킹 시도는 문 앞에서", points: ["해킹 시도 · 나쁜 봇 차단", "진짜 서버 위치는 숨김", "나라별로 접속 막기"] },
  { name: "디스코드 봇", head: "조용히, 24시간", points: ["낯선 접속은 처음부터 막기", "봇이 멈추면 알아서 다시 켜기", "따로 설정할 것 없음"] },
];

function Cta({ main = "무료로 시작" }: { main?: string }) {
  return (
    <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
      <Link href="/register" className="rounded-full bg-white px-8 py-3.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-0.5 hover:bg-white/90">{main}</Link>
      <Link href="/#plans" className="rounded-full border border-white/20 px-8 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">요금 보기</Link>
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
          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 lg:grid-cols-[1.05fr_1fr]">
            <div className="fade-up text-center lg:text-left">
              <h1 className="fp-h-xl font-extrabold tracking-tight">
                <span className="text-grad block">공격은 막고,</span>
                <span className="text-grad-accent block">플레이는 그대로.</span>
              </h1>
              <p className="mt-7 whitespace-nowrap fp-lead text-muted">모든 공격을 알아서, 모든 서버에 기본으로.</p>
              <div className="mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
                <Link href="/order?mode=free&line=MINECRAFT" className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#05060a] transition hover:-translate-y-0.5 hover:bg-white/90">무료 서버로 써보기</Link>
                <Link href="/#plans" className="rounded-full border border-white/20 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">요금 보기</Link>
              </div>
              <div className="mt-12 grid max-w-lg grid-cols-4 gap-4 text-center lg:text-left">
                {[["0원", "추가 요금"], ["24시간", "항상 켜짐"], ["자동", "공격 감지"], ["전부", "기본 포함"]].map(([a, b]) => (
                  <div key={b}><div className="text-xl font-extrabold sm:text-2xl">{a}</div><div className="mt-1 text-xs text-muted">{b}</div></div>
                ))}
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/shield/hero.webp" alt="보호막에 둘러싸인 서버" className={`fade-up float-slow mx-auto w-full max-w-[520px] ${mask}`} />
          </div>
        </section>

        {/* 봇 차단 · 나라 차단 */}
        {ROWS.map((r, i) => (
          <section key={r.tag} className="relative overflow-hidden">
            <div className={`relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-12 lg:grid-cols-2 ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.img} alt="" className={`reveal mx-auto w-full max-w-[480px] ${mask}`} />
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

        {/* 자동 방어 */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_0%,rgba(248,113,113,.10),transparent)]" />
          <div className="relative mx-auto max-w-6xl px-5 py-12 text-center">
            <h2 className="reveal fp-h font-extrabold tracking-tight">공격이 오면,<br /><span className="text-grad-accent">알아서 더 단단하게.</span></h2>
            <p className="reveal mx-auto mt-6 max-w-2xl fp-lead text-muted">밤에 자고 있어도, 학교에 있어도 괜찮아요. Shield 가 혼자 판단하고 혼자 막아요.</p>
            <div className="reveal mx-auto mt-12 grid gap-4 text-left md:grid-cols-3">
              {STEPS.map((x, k) => (
                <div key={x.n} className={`relative rounded-3xl border bg-white/[0.03] p-7 ${x.tone}`}>
                  <div className="flex items-center justify-between text-xs text-muted"><span>{x.n} · {x.when}</span>{k < 2 && <span className="hidden text-white/30 md:inline">→</span>}</div>
                  <div className={`mt-3 text-2xl font-extrabold ${k === 1 ? "text-[#f87171]" : k === 2 ? "text-[#6ee7a0]" : ""}`}>{x.state}</div>
                  <p className="mt-3 text-sm leading-relaxed text-muted">{x.text}</p>
                </div>
              ))}
            </div>
            <p className="reveal mt-8 text-sm text-muted">원하면 버튼 하나로 직접 켜고 끌 수도 있어요.</p>
            <div className="reveal"><Cta main="지금 무료로 지키기" /></div>
          </div>
        </section>

        {/* 모든 서버 */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_100%,rgba(139,92,246,.14),transparent)]" />
          <div className="relative mx-auto max-w-7xl px-5 py-12 text-center">
            <h2 className="reveal fp-h font-extrabold tracking-tight">무엇을 올려도<br /><span className="text-grad-accent">같이 지켜요.</span></h2>
            <p className="reveal mx-auto mt-6 max-w-2xl fp-lead text-muted">서버 종류에 맞춰 알아서 방어해요. 따로 설정하거나 돈을 더 낼 필요 없어요.</p>
            <div className="mt-12 grid gap-4 text-left sm:grid-cols-2 lg:grid-cols-4">
              {KINDS.map((k) => (
                <div key={k.name} className="reveal rounded-3xl border border-white/10 bg-white/[0.03] p-7 transition hover:-translate-y-1 hover:border-accent/50">
                  <ShieldIcon className="h-7 w-7 text-accent" />
                  <div className="mt-5 text-sm text-muted">{k.name}</div>
                  <h3 className="mt-1 text-xl font-bold">{k.head}</h3>
                  <ul className="mt-5 space-y-2.5 text-sm text-white/75">
                    {k.points.map((p) => <li key={p} className="flex gap-2"><span style={{ color: GREEN }}>✓</span>{p}</li>)}
                  </ul>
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
            <p className="reveal mt-6 fp-lead text-white/60">가입하고 서버를 만들면 Shield 는 이미 켜져 있어요.</p>
            <Link href="/register" className="reveal mt-10 inline-block rounded-full bg-white px-12 py-5 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5">무료로 시작</Link>
            <div className="mt-16 flex flex-wrap justify-center gap-5 text-xs text-white/40"><Link href="/legal/terms">이용약관</Link><Link href="/legal/privacy">개인정보처리방침</Link><span>© 2026 Aude Host</span></div>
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
