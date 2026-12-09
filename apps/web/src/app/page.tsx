import Link from "next/link";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { DISCORD_URL, DiscordIcon } from "@/components/Discord";
import { ModelSpin } from "@/components/ModelSpin";
import { VoxelStage } from "@/components/VoxelStage";
import { FullPage } from "@/components/FullPage";
import { CountUp } from "@/components/CountUp";
import { Typing } from "@/components/Typing";
import { tiersFor } from "@/lib/plans";
import { AiChatDemo } from "@/components/AiChatDemo";
import { subdomainBases } from "@aude/core/cloudflare";
import { COMPANY_LINE } from "@/lib/company";
import { LEGAL_DOCS } from "@/lib/legal";
import type { Preset } from "@/lib/voxels";
import { publicReviews, reviewStats } from "@aude/core/reviews";
import { publicSiteStats } from "@aude/core/siteStats";

export const dynamic = "force-dynamic";

// public/img/<name>.(webp|jpg|png) 가 있으면 사진을, 없으면 복셀 장면을 보여줍니다.
function photo(name: string) {
  for (const ext of ["webp", "jpg", "jpeg", "png"]) if (existsSync(join(process.cwd(), "public", "img", `${name}.${ext}`))) return `/img/${name}.${ext}`;
  return null;
}

const ROWS: { slug: string; href: string; title: string; preset: Preset; seed?: number }[] = [
  { slug: "minecraft", href: "/order?mode=free&line=MINECRAFT", title: "마인크래프트", preset: "island", seed: 3 },
  { slug: "discord-bot", href: "/order?mode=pool&line=DISCORD_BOT", title: "디스코드 봇", preset: "robot" },
  { slug: "apps", href: "/order?mode=pool&line=APP", title: "앱 · 웹사이트", preset: "rack" },
  { slug: "database", href: "/order?mode=pool&line=DATABASE", title: "데이터베이스", preset: "rack" },
];

const FEATURES = [
  ["1분 안에 시작", "주문 즉시 서버가 만들어지고 바로 켜져요."],
  ["웹 콘솔", "켜기, 끄기, 명령 입력을 한 화면에서."],
  ["파일 관리", "올리고, 고치고, 내려받기까지 브라우저에서."],
  ["자동 백업", "정해둔 시간에 저장하고 클릭 한 번에 복원."],
  ["자동 업데이트", "고친 내용이 서버에도 알아서 반영돼요."],
  ["내 주소", "krl.kr · mine.pub 무료 주소, 자물쇠 보안까지 자동."],
  ["공격 자동 차단", "모든 서버 기본 제공, 마인크래프트는 봇 접속까지 막아요."],
  ["자동 복구", "서버가 멈추면 스스로 다시 켜고 알려줘요."],
  ["데이터베이스 무제한", "데이터 저장 공간은 개수 제한 없이 만들어요."],
  ["친구와 함께 관리", "초대하고 역할별로 권한을 나눠요."],
  ["AI 도우미", "모르는 건 물어보면 대신 해줘요."],
];

const WORDS = ["무료 마인크래프트 서버", "24시간 디스코드 봇", "데이터베이스", "나만의 웹사이트", "말로 만드는 서버", "친구들과 함께 쓰는 서버"];

const PAGES = ["시작", "무료 사양", "저렴한 가격", "서버 고르기", "장점", "AI", "주소", "공격 막기", "기능", "후기", "디스코드", "지금 시작"];

export default async function Home() {
  const user = await getUser().catch(() => null);
  // 고객 사례 (관리자가 고른 것) 를 먼저, 없으면 최근 공개 후기
  const featured = await publicReviews({ featured: true, limit: 3 }).catch(() => []);
  const cases = featured.length ? featured : await publicReviews({ limit: 3 }).catch(() => []);
  const reviewCount = (await reviewStats().catch(() => ({ count: 0 }))).count;
  const live = await publicSiteStats().catch(() => null);
  const free = "/order?mode=free&line=MINECRAFT";
  const bases = subdomainBases();
  const DOMAINS = (bases.length ? bases : ["krl.kr", "mine.pub"]).slice(0, 2);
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
          <p className="fade-up mx-auto mt-6 fp-lead text-white/75">{["무료 4GB 램", "20GB 저장공간", "24시간 작동", "AI 도우미"].map((x, i) => <span key={x}>{i ? " · " : ""}<span className="whitespace-nowrap">{x}</span></span>)}</p>
          <div className="fade-up mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-white px-8 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-0.5">무료 서버 받기</Link>
            <Link href={user ? "/dashboard" : "/pricing"} className="rounded-full border border-white/20 px-8 py-4 text-base font-semibold text-white transition hover:bg-white/10">{user ? "대시보드" : "요금제 보기"}</Link>
          </div>
        </div>
      </section>

      {/* 사양 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_45%,rgba(111,180,255,.12),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">무료 서버 사양</h2>
          <ModelSpin src="/models/island.glb?v=1" poster="/img/minecraft.webp" className="reveal mx-auto h-[24svh] w-full max-w-xl md:h-[30vh]" />
          <div className="reveal mx-auto grid max-w-3xl grid-cols-3 gap-3 md:gap-4 md:divide-x md:divide-white/10">
            {([["램 (RAM)", 4096, "MB"], ["CPU", 4, "코어"], ["저장공간", 20480, "MB"]] as const).map(([a, b, unit]) => (
              <div key={a}><div className="text-sm tracking-widest text-white/50">{a}</div>
                <div className="mt-2 whitespace-nowrap text-[clamp(1.3rem,5vw,3.4rem)] font-extrabold leading-none"><CountUp to={b} /><span className="ml-1 text-[0.45em] font-bold text-white/60">{unit}</span></div>
              </div>
            ))}
          </div>
          <div className="reveal mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-[#a9d4ff] px-8 py-4 text-base font-bold text-[#05060a] hover:bg-[#c4e2ff]">무료 서버 받기</Link>
            <Link href="/pricing" className="text-sm font-semibold text-muted hover:text-white">유료 서버 보기 →</Link>
          </div>
        </div>
      </section>

      {/* 저렴한 가격 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_50%_45%,rgba(139,92,246,.16),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">더 필요하면<br /><span className="text-grad-accent">월 500원부터.</span></h2>
          <div className="reveal mx-auto mt-6 grid max-w-3xl grid-cols-2 gap-3 md:mt-8 md:grid-cols-4">
            {([["디스코드 봇", "DISCORD_BOT", "/img/thumb/discord-bot.webp"], ["앱 · 웹사이트", "APP", "/img/thumb/apps.webp"], ["데이터베이스", "DATABASE", "/img/thumb/database.webp"], ["마인크래프트", "MINECRAFT", "/img/thumb/minecraft.webp"]] as const).map(([t, c, img]) => (
              <Link key={c} href={`/order?mode=pool&line=${c}`} className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] text-left transition hover:-translate-y-1 hover:border-white/25">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async" src={img} alt="" className="aspect-[5/2] w-full object-cover md:aspect-[16/9]" />
                <div className="px-4 py-2.5 md:py-3">
                  <div className="text-sm text-muted">{t}</div>
                  <div className="mt-0.5 text-2xl font-extrabold">{(tiersFor(c)[0]?.priceKrw ?? 0).toLocaleString()}원<span className="ml-1 text-xs font-normal text-muted">부터</span></div>
                </div>
              </Link>
            ))}
          </div>
          <Link href="/pricing" className="reveal mt-6 inline-block rounded-full bg-white px-8 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-0.5">요금제 보기</Link>
        </div>
      </section>

      {/* 어떤 서버를 만들까요 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-3 md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">어떤 서버를 만들까요?</h2>
          <div className="mt-5 grid grid-cols-2 gap-3 md:mt-8 md:gap-4 lg:grid-cols-4">
            {ROWS.map((r) => (
              <Link key={r.slug} href={r.href} className="reveal group block overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:-translate-y-1 hover:border-white/25 md:rounded-3xl">
                <div className="overflow-hidden bg-[#0b0d14]">
                  {photo(r.slug) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" decoding="async" src={photo(r.slug)!} alt={r.title} className="h-[13svh] w-full object-cover transition duration-500 group-hover:scale-[1.05] md:h-[clamp(120px,18vh,300px)]" />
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

      {/* 장점 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-3 md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">왜 Aude 인가요?</h2>
          <div className="mt-5 grid gap-3 md:mt-10 md:grid-cols-3 md:gap-5">
            {([
              ["완전 무료", "추가 비용 없이 0원이에요.", "/img/minecraft.webp"],
              ["쉬운 시작", "어려운 설정 없이 클릭 한 번이면 켜져요.", "/img/landing/start.webp"],
              ["공격 차단 기본", "나쁜 접속은 알아서 막아줘요.", "/img/shield/gate.webp"],
            ] as const).map(([t, d, img]) => (
              <div key={t} className="reveal flex items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-4 md:block md:p-7">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async" src={img} alt="" className="h-[11svh] w-[11svh] shrink-0 object-contain [mask-image:radial-gradient(closest-side,#000_70%,transparent)] md:mx-auto md:h-44 md:w-44" />
                <div className="md:mt-4 md:text-center">
                  <h3 className="text-xl font-extrabold md:text-2xl">{t}</h3>
                  <p className="mt-1 text-sm text-muted md:text-base">{d}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AI */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_80%_50%,rgba(111,180,255,.12),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-6 px-5 py-3 md:py-10 lg:grid-cols-2 lg:gap-12">
          <div className="reveal">
            <h2 className="fp-h font-extrabold tracking-tight">말로 부탁하면<br /><span className="text-grad-accent">AI</span>가 대신 해요.</h2>
            <ul className="mt-10 hidden space-y-5 fp-lead text-white/70 md:block">
              <li className="flex gap-3"><span className="text-accent">●</span>“마크 서버 만들어줘” 한 마디로 생성부터 설치까지</li>
              <li className="flex gap-3"><span className="text-accent">●</span>만든 코드를 알려주면 서버에 알아서 올려줘요</li>
              <li className="flex gap-3"><span className="text-accent">●</span>문제가 생기면 원인과 해결 방법을 쉽게 알려줘요</li>
              <li className="flex gap-3"><span className="text-accent">●</span>위험한 작업은 먼저 물어보고 해요 (자동 모드로 바로 하게도 가능)</li>
            </ul>
          </div>
          <div className="reveal rounded-3xl border border-white/10 bg-white/[0.03] shadow-[0_30px_80px_-30px_rgba(111,180,255,.3)]">
            <AiChatDemo />
          </div>
        </div>
      </section>

      {/* 도메인 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_20%_50%,rgba(167,139,250,.14),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 py-3 md:py-10 lg:grid-cols-2">
          <div className="reveal">
            <h2 className="fp-h font-extrabold tracking-tight">숫자 대신<br /><span className="text-grad-accent">기억하기 쉬운 주소로 접속해요.</span></h2>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" decoding="async" src="/img/landing/domain.webp" alt="" className="mx-auto mt-3 h-[15svh] w-auto [mask-image:radial-gradient(closest-side,#000_72%,transparent)] md:hidden" />
            <ul className="mt-10 hidden space-y-5 fp-lead text-muted md:block">
              <li className="flex gap-3"><span className="text-accent">●</span>{DOMAINS.join(" · ")} 주소 무료</li>
              <li className="flex gap-3"><span className="text-accent">●</span>마인크래프트도 주소만 입력하면 바로 접속</li>
              <li className="flex gap-3"><span className="text-accent">●</span>갖고 있는 내 주소도 연결, 보안은 자동</li>
            </ul>
          </div>
          <div className="reveal space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" decoding="async" src="/img/landing/domain.webp" alt="" className="mx-auto hidden h-[30vh] w-auto [mask-image:radial-gradient(closest-side,#000_72%,transparent)] md:block" />
            {DOMAINS.flatMap((d, i) => [[`play.${d}`, "마인크래프트"], [i ? `shop.${d}` : `mybot.${d}`, i ? "웹사이트" : "디스코드 봇"]]).map(([addr, what]) => (
              <div key={addr} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-3 md:px-6 md:py-5">
                <i className="h-2.5 w-2.5 rounded-full bg-[#6ee7a0]" />
                <span className="min-w-0 flex-1 truncate font-mono text-lg font-bold sm:text-xl">{addr}</span>
                <span className="shrink-0 text-sm text-muted">{what}</span>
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
          <img loading="lazy" decoding="async" src="/img/shield/hero.webp" alt="" className="reveal mx-auto h-[30svh] w-auto object-contain [mask-image:radial-gradient(closest-side,#000_72%,transparent)] lg:h-[56vh]" />
          <div className="reveal text-center lg:text-left">
            <h2 className="fp-h font-extrabold tracking-tight">누가 공격해도<br /><span className="text-grad-accent">서버는 켜져 있어요.</span></h2>
            <ul className="mx-auto mt-6 inline-block space-y-2 text-left text-base text-white/80 md:text-lg">
              {["Audefend 가 나쁜 접속을 알아서 막아요", "공격이 세지면 더 세게 막아요", "모든 서버에 무료로 들어 있어요"].map((x) => <li key={x}><span className="mr-2 text-[#6ee7a0]">✓</span>{x}</li>)}
            </ul>
            <div><Link href="/shield" className="mt-6 inline-block rounded-full bg-white px-8 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-0.5">Audefend 알아보기</Link></div>
          </div>
        </div>
      </section>

      {/* 기능 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-3 md:py-10 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <h2 className="reveal fp-h font-extrabold tracking-tight">필요한 건<br /><span className="text-grad">다 들어 있어요.</span></h2>
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3">
            {FEATURES.map(([a]) => (
              <li key={a} className="reveal flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm font-semibold md:gap-2.5 md:px-5 md:py-4 md:text-base lg:text-lg">
                <span className="text-[#6ee7a0]">✓</span>{a}
              </li>
            ))}
          </ul>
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
            <img loading="lazy" decoding="async" src="/img/review-user.png" alt="" className="h-11 w-11 rounded-full" />
            <span className="text-base text-muted">무료 서버 이용자</span>
          </div>
          {cases.length > 0 && (
            <div className="reveal mx-auto mt-10 grid max-w-4xl gap-4 text-left md:grid-cols-3">
              {cases.map((r, i) => (
                <a key={r.id} href="/reviews" className={`${i > 0 ? "hidden md:block " : ""}rounded-3xl border border-white/10 bg-white/[0.03] p-5 transition hover:-translate-y-0.5 hover:border-accent/60`}>
                  <div className="text-sm text-[#ffd166]">{"★".repeat(r.rating)}</div>
                  <p className="mt-2 line-clamp-4 text-[15px] leading-relaxed text-white/85">{r.body}</p>
                  <div className="mt-3 text-xs text-muted">{r.name}{r.uses[0] ? ` · ${r.uses[0]}` : ""}</div>
                </a>
              ))}
            </div>
          )}
          <a href="/reviews" className="reveal mt-8 inline-block text-base font-semibold text-white/70 hover:text-white">{reviewCount > 0 ? `후기 ${reviewCount}개 모두 보기` : "이용 후기 보기"} →</a>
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
          {live && (
            <div className="reveal mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-3">
              {([[live.running, "지금 돌아가는 서버"], [live.created, "지금까지 만든 서버"], [live.users, "가입한 사람"]] as const).map(([n, l]) => (
                <div key={l} className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-4"><div className="text-2xl font-extrabold md:text-3xl"><CountUp to={n} /></div><div className="mt-1 text-xs text-muted md:text-sm">{l}</div></div>
              ))}
            </div>
          )}
          <div className="reveal mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-white/60"><a href="/showcase" className="hover:text-white">서버 둘러보기 →</a><a href="/reviews" className="hover:text-white">이용 후기 →</a></div>
          <div className="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-white/40"><a href="/faq">자주 묻는 질문</a><a href="/docs">사용 가이드</a><a href="/support">고객지원</a>{LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>)}<span>© {new Date().getFullYear()} Aude Host</span></div>
          <p className="mt-3 text-xs text-white/40">{COMPANY_LINE}</p>
        </div>
      </section>
      </FullPage>
    </Shell>
  );
}
