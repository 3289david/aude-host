import Link from "next/link";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Shell } from "@/components/Shell";
import { DISCORD_URL, DiscordIcon } from "@/components/Discord";
import { ModelSpin } from "@/components/ModelSpin";
import { VoxelStage } from "@/components/VoxelStage";
import { FullPage } from "@/components/FullPage";
import { CountUp } from "@/components/CountUp";
import { Typing } from "@/components/Typing";
import { PoolDemo } from "@/components/PoolDemo";
import { COMPANY_LINE } from "@/lib/company";
import { LEGAL_DOCS } from "@/lib/legal";
import type { Preset } from "@/lib/voxels";

export const dynamic = "force-dynamic";

// public/img/<name>.(webp|jpg|png) 가 있으면 사진을, 없으면 복셀 장면을 보여줍니다.
function photo(name: string) {
  for (const ext of ["webp", "jpg", "jpeg", "png"]) if (existsSync(join(process.cwd(), "public", "img", `${name}.${ext}`))) return `/img/${name}.${ext}`;
  return null;
}

const ROWS: { slug: string; href: string; title: string; preset: Preset; seed?: number }[] = [
  { slug: "minecraft", href: "/order?mode=free&line=MINECRAFT", title: "마인크래프트", preset: "island", seed: 3 },
  { slug: "discord-bot", href: "/servers?new=DISCORD_BOT", title: "디스코드 · 텔레그램 봇", preset: "robot" },
  { slug: "database", href: "/servers?new=DATABASE", title: "데이터베이스", preset: "rack" },
  { slug: "vps", href: "/servers?new=GENERAL", title: "가상 컴퓨터", preset: "rack" },
  { slug: "apps", href: "/servers?new=APP", title: "웹사이트 · 앱", preset: "rack" },
  { slug: "games", href: "/servers?new=GAME", title: "게임 서버", preset: "island", seed: 5 },
];

/** 무료 서버에 들어 있는 것 */
const INCLUDED = ["웹 관리 패널", "무료 주소", "자동 백업", "공격 차단", "AI 도우미", "파일 업로드 무제한"];

const WORDS = ["무료 마인크래프트 서버", "24시간 디스코드 봇", "텔레그램 봇", "나만의 웹사이트", "말로 만드는 서버", "친구들과 함께 쓰는 서버"];

const PAGES = ["시작", "서버 고르기", "후기", "장점", "공격 막기", "사양", "나눠 쓰기", "기본 포함", "Aude Link", "디스코드", "지금 시작"];

export default function Home() {
  const free = "/order?mode=free&line=MINECRAFT";
  return (
    <Shell bare dark stars>
      <FullPage labels={PAGES}>
      {/* 시작: 무료 호스팅 */}
      <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
        <div className="earth-wrap"><div className="earth" /><div className="sunrise" /></div>
        <div className="relative mx-auto max-w-7xl px-5 pb-[26vh] pt-12 text-center md:pt-20">
          <h1 className="fade-up fp-h-xl font-extrabold tracking-tight">
            <span className="text-grad block">누구나 가능한</span>
            <span className="mt-1 block min-h-[2.3em] sm:min-h-[1.15em]"><Typing words={WORDS} className="text-grad-accent" /></span>
          </h1>
          <p className="fade-up mx-auto mt-6 fp-lead text-white/75">{["무료 4GB 램", "20GB 저장공간", "24시간 작동", "AI 도우미"].map((x, i) => <span key={x} className="whitespace-nowrap">{i ? " · " : ""}{x}</span>)}</p>
          <div className="fade-up mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-white px-8 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-0.5">무료 서버 받기</Link>
            <Link href="/dashboard" className="rounded-full border border-white/20 px-8 py-4 text-base font-semibold text-white transition hover:bg-white/10">대시보드</Link>
          </div>
        </div>
      </section>

      {/* 어떤 서버를 만들까요 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-3 md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">어떤 서버를 만들까요?</h2>
          <div className="mt-5 grid grid-cols-2 gap-3 md:mt-8 md:gap-4 lg:grid-cols-3">
            {ROWS.map((r) => (
              <Link key={r.slug} href={r.href} className="reveal group block overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:-translate-y-1 hover:border-white/25 md:rounded-3xl">
                <div className="overflow-hidden bg-[#0b0d14]">
                  {photo(r.slug) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo(r.slug)!} alt={r.title} className="h-[13svh] w-full object-cover transition duration-500 group-hover:scale-[1.05] md:h-[clamp(120px,18vh,300px)]" />
                  ) : (
                    <VoxelStage preset={r.preset} seed={r.seed} className="pointer-events-none h-[13svh] w-full md:h-[clamp(120px,18vh,300px)]" />
                  )}
                </div>
                <div className="flex items-center justify-between gap-3 px-3 py-2.5 md:px-6 md:py-4">
                  <h3 className="truncate text-sm font-bold md:text-xl">{r.title}</h3>
                  <span className="hidden text-lg text-muted transition group-hover:translate-x-1 group-hover:text-accent md:inline">↗</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 후기 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_50%_50%,rgba(139,92,246,.16),transparent)]" />
        <div className="relative mx-auto max-w-4xl px-5 py-3 text-center md:py-10">
          <div className="reveal text-2xl text-[#ffd166] md:text-3xl">★★★★★</div>
          <blockquote className="reveal mt-6 text-[clamp(1.15rem,2.4vw,1.9rem)] font-bold leading-relaxed text-white/90">
            &ldquo;무료임에도 RAM 4GB와 넉넉한 저장 공간을 제공한다는 점이 정말 좋습니다. 아마 사양으로는 우리나라에서 가장 많이 주는것 같네요. 마크서버는 물론이고 디스코드봇도 같이 돌릴 수 있는 기능이 정말 편합니다. 관리패널도 다른곳들과는 다르게 쉽고 편해서 초보인 저도 쉽게 시작할 수 있었습니다&rdquo;
          </blockquote>
          <div className="reveal mt-6 flex items-center justify-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/review-user.png" alt="" className="h-11 w-11 rounded-full" />
            <span className="text-base text-muted">무료 서버 이용자</span>
          </div>
        </div>
      </section>

      {/* 장점 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-3 md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">왜 Aude 인가요?</h2>
          <div className="mt-5 grid gap-3 md:mt-10 md:grid-cols-3 md:gap-5">
            {([
              ["완전 무료", "추가 비용 없이 0원이에요.", "/img/minecraft.png"],
              ["쉬운 시작", "어려운 설정 없이 클릭 한 번이면 켜져요.", "/img/landing/domain.webp"],
              ["공격 차단 기본", "나쁜 접속은 알아서 막아줘요.", "/img/shield/hero.webp"],
            ] as const).map(([t, d, img]) => (
              <div key={t} className="reveal flex items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-4 md:block md:p-7">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt="" className="h-[11svh] w-[11svh] shrink-0 object-contain [mask-image:radial-gradient(closest-side,#000_70%,transparent)] md:mx-auto md:h-44 md:w-44" />
                <div className="md:mt-4 md:text-center">
                  <h3 className="text-xl font-extrabold md:text-2xl">{t}</h3>
                  <p className="mt-1 text-sm text-muted md:text-base">{d}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 공격 막기 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_30%_50%,rgba(248,113,113,.12),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-4 px-5 py-3 md:py-10 lg:grid-cols-2 lg:gap-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/shield/hero.webp" alt="" className="reveal mx-auto h-[30svh] w-auto object-contain [mask-image:radial-gradient(closest-side,#000_72%,transparent)] lg:h-[56vh]" />
          <div className="reveal text-center lg:text-left">
            <h2 className="fp-h font-extrabold tracking-tight">누가 공격해도<br /><span className="text-grad-accent">서버는 켜져 있어요.</span></h2>
            <ul className="mx-auto mt-6 inline-block space-y-2 text-left text-base text-white/80 md:text-lg">
              {["Audefend 가 나쁜 접속을 알아서 막아요", "공격이 세지면 더 세게 막아요", "모든 서버에 무료로 들어 있어요"].map((x) => <li key={x}><span className="mr-2 text-[#6ee7a0]">✓</span>{x}</li>)}
            </ul>
            <div><Link href="/shield" className="mt-6 inline-block rounded-full bg-white px-8 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-0.5">Audefend 알아보기</Link></div>
          </div>
        </div>
      </section>

      {/* 사양 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_45%,rgba(111,180,255,.12),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">무료 서버 사양</h2>
          <ModelSpin src="/models/island.glb?v=1" poster="/img/minecraft.png" className="reveal mx-auto h-[24svh] w-full max-w-xl md:h-[30vh]" />
          <div className="reveal mx-auto grid max-w-3xl grid-cols-2 gap-4 md:divide-x md:divide-white/10">
            {([["램 (RAM)", 4096, "MB"], ["저장공간", 20480, "MB"]] as const).map(([a, b, unit]) => (
              <div key={a}><div className="text-sm tracking-widest text-white/50">{a}</div>
                <div className="mt-2 whitespace-nowrap text-[clamp(1.8rem,5vw,3.4rem)] font-extrabold leading-none"><CountUp to={b} /><span className="ml-1 text-[0.45em] font-bold text-white/60">{unit}</span></div>
              </div>
            ))}
          </div>
          <div className="reveal mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-[#a9d4ff] px-8 py-4 text-base font-bold text-[#05060a] hover:bg-[#c4e2ff]">무료 서버 받기</Link>
            <Link href="/pricing" className="text-sm font-semibold text-muted hover:text-white">더 큰 사양 보기 →</Link>
          </div>
        </div>
      </section>

      {/* 나눠 쓰기 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_50%_50%,rgba(139,92,246,.14),transparent)]" />
        <div className="relative mx-auto max-w-3xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">하나 사서<br /><span className="text-grad-accent">나눠 써요.</span></h2>
          <p className="reveal mt-4 fp-lead text-muted">램 · 저장공간을 한 번 사면, 원하는 만큼 나눠서 서버를 여러 개 만들 수 있어요.</p>
          <div className="reveal mx-auto mt-8 max-w-xl text-left"><PoolDemo /></div>
        </div>
      </section>

      {/* 기본 포함 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="relative mx-auto max-w-4xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">모든 서버에 기본 포함</h2>
          <div className="reveal mx-auto mt-8 grid max-w-2xl grid-cols-2 gap-3 md:grid-cols-3">
            {INCLUDED.map((x) => <div key={x} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-5 text-base font-bold md:text-lg"><span className="mr-2 text-[#6ee7a0]">✓</span>{x}</div>)}
          </div>
        </div>
      </section>

      {/* Aude Link */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_80%_50%,rgba(110,231,160,.10),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-4 px-5 py-3 md:py-10 lg:grid-cols-2 lg:gap-14">
          <div className="reveal text-center lg:text-left">
            <h2 className="fp-h font-extrabold tracking-tight">내 컴퓨터 서버도<br /><span className="text-[#6ee7a0]">주소 하나로.</span></h2>
            <p className="mt-4 fp-lead text-muted">Aude Link · 공유기 설정 없이 바로 열어요.</p>
            <Link href="/link" className="mt-6 inline-block rounded-full bg-white px-8 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-0.5">Aude Link 보기</Link>
          </div>
          <ModelSpin src="/models/link.glb?v=1" poster="/img/link/hero.webp" className="reveal mx-auto h-[34svh] w-full max-w-xl lg:h-[56vh]" />
        </div>
      </section>

      {/* 디스코드 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_50%_50%,rgba(88,101,242,.22),transparent)]" />
        <div className="relative mx-auto max-w-4xl px-5 py-3 text-center md:py-10">
          <DiscordIcon className="reveal mx-auto h-20 w-20 text-[#8d97ff]" />
          <h2 className="reveal mt-6 fp-h font-extrabold tracking-tight">디스코드에서 만나요</h2>
          <p className="reveal mt-4 fp-lead text-muted">궁금한 건 바로 답해 드려요.</p>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="reveal mt-8 inline-block rounded-full bg-[#5865F2] px-10 py-4 text-lg font-bold text-white transition hover:-translate-y-0.5">디스코드 참여하기</a>
        </div>
      </section>

      {/* 지금 시작 */}
      <section className="relative min-h-[80vh] overflow-hidden border-t border-white/5">
        <div className="planet-wrap"><div className="planet warm" /></div>
        <div className="relative mx-auto max-w-5xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h-xl font-extrabold tracking-tight"><span className="text-grad">고민하지 말고</span><br /><span className="text-grad-accent">시작해 보세요.</span></h2>
          <div className="reveal mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-white px-10 py-4 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5">무료로 시작</Link>
          </div>
          <div className="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-white/40">{LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>)}<span>© 2026 Aude Host</span></div>
          <p className="mt-3 text-xs text-white/40">{COMPANY_LINE}</p>
        </div>
      </section>
      </FullPage>
    </Shell>
  );
}
