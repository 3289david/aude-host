import Link from "next/link";
import { TUNNEL_PLANS } from "@aude/core/tunnels";
import { Shell } from "@/components/Shell";
import { FullPage } from "@/components/FullPage";
import { COMPANY_LINE } from "@/lib/company";

export const metadata = {
  title: "Aude Link · 내 컴퓨터로 서버 열기",
  description: "공유기 설정 없이, 내 컴퓨터에서 돌리는 마인크래프트 서버를 주소 하나로 친구들에게 열어요. 무료로 시작.",
};

const GREEN = "#6ee7a0";
const PAGES = ["시작", "공유기 설정 없이", "3단계", "PC · 모바일", "요금", "지금 시작"];
const mask = "[mask-image:radial-gradient(closest-side,#000_72%,transparent)]";

function Start({ label = "무료로 시작" }: { label?: string }) {
  return <Link href="/tunnels" className="inline-block rounded-full bg-white px-8 py-3.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-0.5 hover:bg-white/90">{label}</Link>;
}

export default function LinkLanding() {
  const free = TUNNEL_PLANS.FREE, pro = TUNNEL_PLANS.PRO;
  return (
    <Shell bare dark stars>
      <FullPage labels={PAGES}>
        {/* 시작 */}
        <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(45%_55%_at_70%_50%,rgba(139,92,246,.22),transparent)]" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 lg:grid-cols-[1.05fr_1fr]">
            <div className="fade-up text-center lg:text-left">
              <h1 className="fp-h-xl font-extrabold tracking-tight">
                <span className="text-grad block">내 컴퓨터가,</span>
                <span className="text-grad-accent block">서버가 돼요.</span>
              </h1>
              <p className="mt-7 fp-lead text-muted">프로그램 하나 켜면 친구들이 바로 들어와요.</p>
              <div className="mt-9"><Start /></div>
              <div className="mt-12 grid max-w-md grid-cols-3 gap-4 text-center lg:text-left">
                {[["0원", "시작 비용"], ["1분", "설정 시간"], ["0번", "공유기 설정"]].map(([a, b]) => (
                  <div key={b}><div className="text-2xl font-extrabold">{a}</div><div className="mt-1 text-xs text-muted">{b}</div></div>
                ))}
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/link/hero.webp" alt="컴퓨터에서 섬으로 이어지는 빛" className={`fade-up float-slow mx-auto w-full max-w-[480px] ${mask}`} />
          </div>
        </section>

        {/* 공유기 설정 없이 */}
        <section className="relative overflow-hidden">
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-12 lg:grid-cols-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/link/bridge.webp" alt="" className={`reveal mx-auto w-full max-w-[520px] ${mask}`} />
            <div className="reveal">
              <h2 className="fp-h font-extrabold tracking-tight">공유기 설정,<br />이제 그만.</h2>
              <p className="mt-6 max-w-lg fp-lead text-muted">포트 열기도, 복잡한 설정도 없어요. 친구들은 Aude 주소로 들어오고, 그 길은 내 컴퓨터로 이어져요.</p>
              <ul className="mt-8 space-y-4 text-lg text-white/80">
                {["포트 열기 필요 없음", "우리 집 IP 는 숨겨져요", "창만 켜 두면 끝"].map((p) => <li key={p} className="flex gap-3"><span style={{ color: GREEN }}>✓</span>{p}</li>)}
              </ul>
            </div>
          </div>
        </section>

        {/* 3단계 */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_50%_0%,rgba(139,92,246,.14),transparent)]" />
          <div className="relative mx-auto max-w-6xl px-5 py-12 text-center">
            <h2 className="reveal fp-h font-extrabold tracking-tight">딱 3단계.</h2>
            <div className="reveal mt-12 grid gap-4 text-left md:grid-cols-3">
              {[["01", "프로그램 받기", "대시보드에서 받아 실행해요."], ["02", "키 붙여 넣기", "처음 한 번만 하면 돼요."], ["03", "주소 알려주기", "친구들이 바로 들어와요."]].map(([n, a, b]) => (
                <div key={n} className="rounded-3xl border border-white/10 bg-white/[0.03] p-7">
                  <div className="font-mono text-sm text-accent">{n}</div>
                  <div className="mt-3 text-2xl font-extrabold">{a}</div>
                  <p className="mt-2 text-sm text-muted">{b}</p>
                </div>
              ))}
            </div>
            <div className="reveal mt-10"><Start /></div>
          </div>
        </section>

        {/* PC · 모바일 */}
        <section className="relative overflow-hidden">
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-12 lg:grid-cols-2">
            <div className="reveal lg:order-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/img/link/devices.webp" alt="" className={`mx-auto w-full max-w-[480px] ${mask}`} />
            </div>
            <div className="reveal">
              <h2 className="fp-h font-extrabold tracking-tight">PC 도, 모바일도<br /><span className="text-grad-accent">같이 놀아요.</span></h2>
              <p className="mt-6 max-w-lg fp-lead text-muted">자바 에디션은 물론, 프로에서는 휴대폰 · 콘솔용 베드락 서버도 열 수 있어요.</p>
            </div>
          </div>
        </section>

        {/* 요금 */}
        <section className="relative overflow-hidden">
          <div className="relative mx-auto max-w-5xl px-5 py-12 text-center">
            <h2 className="reveal fp-h font-extrabold tracking-tight">무료로 시작하고,<br /><span className="text-grad-accent">필요하면 프로.</span></h2>
            <div className="reveal mx-auto mt-12 grid max-w-3xl gap-4 text-left sm:grid-cols-2">
              {[
                { p: free, items: [`서버 ${free.tunnels}개`, `동시 접속 ${free.players}명`, "자바 · 기타 게임", "주소:포트 형태"] },
                { p: pro, items: [`서버 ${pro.tunnels}개`, `동시 접속 ${pro.players}명`, "베드락까지 · 속도 제한 없음", "포트 없는 짧은 주소"] },
              ].map(({ p, items }, i) => (
                <div key={p.id} className={`rounded-3xl border p-7 ${i ? "border-accent/50 bg-accent/[0.07]" : "border-white/10 bg-white/[0.03]"}`}>
                  <div className={`text-sm font-bold ${i ? "text-accent" : "text-white/70"}`}>{p.name}</div>
                  <div className="mt-2 text-4xl font-extrabold">{p.priceKrw ? `${p.priceKrw.toLocaleString()}원` : "0원"}<span className="text-sm font-normal text-muted">{p.priceKrw ? " / 30일" : ""}</span></div>
                  <ul className="mt-6 space-y-2.5 text-sm text-white/80">{items.map((x) => <li key={x} className="flex gap-2"><span style={{ color: GREEN }}>✓</span>{x}</li>)}</ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 지금 시작 */}
        <section className="relative min-h-[80vh] overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(45%_60%_at_50%_100%,rgba(139,92,246,.25),transparent)]" />
          <div className="relative mx-auto max-w-4xl px-5 py-16 text-center">
            <h2 className="reveal fp-h-xl font-extrabold tracking-tight"><span className="text-grad">오늘 밤, 친구들과.</span></h2>
            <p className="reveal mt-6 fp-lead text-white/60">가입하고 1분이면 내 서버 주소가 생겨요.</p>
            <div className="reveal mt-10"><Start /></div>
            <div className="mt-16 flex flex-wrap justify-center gap-5 text-xs text-white/40"><Link href="/legal/terms">이용약관</Link><Link href="/legal/privacy">개인정보처리방침</Link><span>© 2026 Aude Host</span></div>
            <p className="mt-4 text-xs text-white/40">{COMPANY_LINE}</p>
          </div>
        </section>
      </FullPage>
    </Shell>
  );
}
