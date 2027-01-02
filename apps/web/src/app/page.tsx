import { freeMonth, launchState } from "@aude/core/launch";
import Link from "next/link";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { DISCORD_URL } from "@/components/Discord";
import { NoticeLine } from "@/components/NoticeLine";
import { ModelSpin } from "@/components/ModelSpin";
import { VoxelStage } from "@/components/VoxelStage";
import { FullPage } from "@/components/FullPage";
import { CountUp } from "@/components/CountUp";
import { Typing } from "@/components/Typing";
import { tiersFor } from "@/lib/plans";
import { AiChatDemo } from "@/components/AiChatDemo";
import { COMPANY_LINE } from "@/lib/company";
import { LEGAL_DOCS } from "@/lib/legal";
import type { Preset } from "@/lib/voxels";
import { publicReviews, reviewStats } from "@aude/core/reviews";
import { publicSiteStats } from "@aude/core/siteStats";
import { domainUrl, businessUrl, statusUrl } from "@aude/core/env";

export const dynamic = "force-dynamic";

// public/img/<name>.(webp|jpg|png) 가 있으면 사진을, 없으면 복셀 장면을 보여줍니다.
function photo(name: string) {
  for (const ext of ["webp", "jpg", "jpeg", "png"]) if (existsSync(join(process.cwd(), "public", "img", `${name}.${ext}`))) return `/img/${name}.${ext}`;
  return null;
}

const ROWS: { slug: string; line: string; href: string; title: string; preset: Preset; seed?: number }[] = [
  { slug: "minecraft", line: "MINECRAFT", href: "/order?mode=free&line=MINECRAFT", title: "마인크래프트", preset: "island", seed: 3 },
  { slug: "discord-bot", line: "DISCORD_BOT", href: "/order?mode=pool&line=DISCORD_BOT", title: "디스코드 봇", preset: "robot" },
  { slug: "apps", line: "APP", href: "/order?mode=pool&line=APP", title: "앱 · 웹사이트", preset: "rack" },
  { slug: "database", line: "DATABASE", href: "/order?mode=pool&line=DATABASE", title: "데이터베이스", preset: "rack" },
];

const WORDS = ["무료 마인크래프트 서버", "24시간 켜진 디스코드 봇", "데이터베이스", "나만의 웹사이트", "친구들과 쓰는 서버"];

const PAGES = ["시작", "무료 서버", "서버 고르기", "AI", "공격 막기", "도메인 · 회사", "후기", "지금 시작"];

export default async function Home() {
  const user = await getUser().catch(() => null);
  // 고객 사례 (관리자가 고른 것) 를 먼저, 없으면 최근 공개 후기
  const featured = await publicReviews({ featured: true, limit: 3 }).catch(() => []);
  const cases = featured.length ? featured : await publicReviews({ limit: 3 }).catch(() => []);
  const reviewCount = (await reviewStats().catch(() => ({ count: 0 }))).count;
  const live = await publicSiteStats().catch(() => null);
  // 체험 기간에는 가입만 받는다: 서버 만들기 버튼 대신 가입 · 안내로
  const launch = await launchState(), early = !launch.open;
  // 첫 달 무료: 회원이면 받을 사람인지, 손님이면 지금 혜택이 켜져 있는지
  const mine = early && user ? await freeMonth(user.id) : null, gift = early ? (user ? !!mine : launch.gift) : !user && launch.gift, maxKrw = mine?.maxKrw ?? launch.maxKrw;
  const free = early ? (user ? (gift ? "/trial" : "/servers") : gift ? "/register?next=/trial" : "/register") : gift ? "/register?next=/trial" : "/order?mode=free&line=MINECRAFT";
  const cta = early ? (user ? (gift ? "내 혜택 보기" : "내 서버 보기") : "미리 가입하기") : null;
  return (
    <Shell bare dark stars>
      <FullPage labels={PAGES}>
      {/* 시작: 무료 호스팅 */}
      <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
        <div className="earth-wrap"><div className="earth" /><div className="sunrise" /></div>
        <div className="relative mx-auto max-w-7xl px-5 pb-[26vh] pt-12 text-center md:pt-20">
          {gift && <Link href="/trial" className="fade-up mb-6 inline-block break-keep rounded-full border border-accent/60 bg-accent/20 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-accent/35 md:text-base"><b>{user ? "첫 달 무료 혜택을 준비해 뒀어요." : "지금 가입하면 첫 달이 무료예요."}</b> <span className="text-white/75 max-sm:block">{maxKrw.toLocaleString()}원 이하 서버, {early ? "서버가 열리면 바로 쓸 수 있어요" : "가입하고 바로 쓸 수 있어요"}{!user && launch.until ? ` · ${launch.until.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" })}까지` : ""}</span></Link>}
          <h1 className="fade-up fp-h-xl font-extrabold tracking-tight">
            <span className="text-grad block">누구나 가능한</span>
            <span className="mt-1 block min-h-[2.3em] sm:min-h-[1.15em]"><Typing words={WORDS} className="text-grad-accent" /></span>
          </h1>
          <p className="fade-up mx-auto mt-6 fp-lead text-white/75">{early ? "친구들과 놀 마크 서버도, 직접 만든 봇도 24시간 켜 둘 수 있어요." : "무료로 시작할 수 있고, 만든 서버는 24시간 켜져 있어요."}</p>
          <div className="fade-up mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-white px-8 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-0.5">{gift && !user ? "1개월 무료 받기" : cta ?? "무료 서버 받기"}</Link>
            <Link href={user ? "/dashboard" : "/pricing"} className="rounded-full border border-white/20 px-8 py-4 text-base font-semibold text-white transition hover:bg-white/10">{user ? "대시보드" : "요금제 보기"}</Link>
          </div>
          <NoticeLine home />
        </div>
      </section>

      {/* 사양 */}
      {/* 무료 서버 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_45%,rgba(111,180,255,.12),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">무료 서버 사양</h2>
          <ModelSpin src="/models/island.glb?v=1" poster="/img/minecraft.webp" className="reveal mx-auto h-[24svh] w-full max-w-xl md:h-[30vh]" />
          <div className="reveal mx-auto grid max-w-3xl grid-cols-3 gap-3 md:gap-4 md:divide-x md:divide-white/10">
            {([["램 (RAM)", 2048, "MB"], ["CPU", 2, "코어"], ["저장공간", 20480, "MB"]] as const).map(([a, b, unit]) => (
              <div key={a}><div className="text-sm tracking-widest text-white/50">{a}</div>
                <div className="mt-2 whitespace-nowrap text-[clamp(1.3rem,5vw,3.4rem)] font-extrabold leading-none"><CountUp to={b} /><span className="ml-1 text-[0.45em] font-bold text-white/60">{unit}</span></div>
              </div>
            ))}
          </div>
          <div className="reveal mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-[#a9d4ff] px-8 py-4 text-base font-bold text-[#05060a] hover:bg-[#c4e2ff]">{cta ?? "무료 서버 받기"}</Link>
            <Link href="/pricing" className="text-sm font-semibold text-muted hover:text-white">유료 서버 보기 →</Link>
          </div>
        </div>
      </section>

      {/* 어떤 서버를 만들까요 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-3 md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">어떤 서버를 만들까요?</h2>
          <div className="mt-5 grid grid-cols-2 gap-3 md:mt-8 md:gap-4 lg:grid-cols-4">
            {ROWS.map((r) => (
              <Link key={r.slug} href={r.href} className="reveal group block overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:-translate-y-1 hover:border-white/25 md:rounded-3xl">
                <div className="overflow-hidden">
                  {photo(r.slug) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" decoding="async" src={photo(r.slug)!} alt={r.title} className="h-[13svh] w-full object-cover transition duration-500 group-hover:scale-[1.05] md:h-[clamp(120px,18vh,300px)]" />
                  ) : (
                    <VoxelStage preset={r.preset} seed={r.seed} className="pointer-events-none h-[13svh] w-full md:h-[clamp(120px,18vh,300px)]" />
                  )}
                </div>
                <div className="px-3 py-2.5 md:px-6 md:py-4">
                  <h3 className="truncate text-sm font-bold md:text-xl">{r.title}</h3>
                  <div className="mt-0.5 text-xs text-muted md:text-sm">{r.line === "MINECRAFT" ? "무료로 시작해요" : `한 달 ${(tiersFor(r.line)[0]?.priceKrw ?? 0).toLocaleString()}원부터`}</div>
                </div>
              </Link>
            ))}
          </div>
          <div className="reveal mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2"><Link href="/advisor" className="text-sm font-semibold text-[#c4b5fd] hover:text-white">어떤 게 맞는지 AI 에게 물어보기 →</Link><Link href="/pricing" className="text-sm font-semibold text-muted hover:text-white">요금제 자세히 보기 →</Link></div>
        </div>
      </section>

      {/* AI */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_80%_50%,rgba(111,180,255,.12),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-6 px-5 py-3 md:py-10 lg:grid-cols-2 lg:gap-12">
          <div className="reveal">
            <h2 className="fp-h font-extrabold tracking-tight">말로 부탁하면<br /><span className="text-grad-accent">AI가 대신 해 줘요.</span></h2>
            <p className="mt-6 fp-lead text-white/70">모르는 게 생기면 찾아보고, 명령어를 복사하고, 붙여 넣을 필요가 없어요. 로그인하면 홈이 바로 채팅창이고, 서버와 도메인을 붙여서 하고 싶은 일을 말하면 AI가 해요.</p>
            <a href="/ai" className="mt-6 inline-block text-sm font-semibold text-[#c4b5fd] hover:text-white">Audest AI 자세히 보기 →</a>
          </div>
          <div className="reveal rounded-3xl border border-white/10 bg-white/[0.03] shadow-[0_30px_80px_-30px_rgba(111,180,255,.3)]">
            <AiChatDemo />
          </div>
        </div>
      </section>

      {/* 공격 막기 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_30%_50%,rgba(248,113,113,.12),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-4 px-5 py-3 md:py-10 lg:grid-cols-2 lg:gap-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src="/img/shield/hero.webp" alt="" className="reveal mx-auto h-[30svh] w-auto object-contain lg:h-[56vh]" />
          <div className="reveal text-center lg:text-left">
            <h2 className="fp-h font-extrabold tracking-tight">누가 공격해도<br /><span className="text-grad-accent lg:whitespace-nowrap">서버는 켜져 있어요.</span></h2>
            <p className="mt-6 fp-lead text-white/75">나쁜 접속은 저희가 알아서 막아요. 모든 서버에 무료로 들어 있어요.</p>
          </div>
        </div>
      </section>


      {/* 도메인 · 회사 · 디스코드 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_60%_50%,rgba(111,180,255,.12),transparent)]" />
        <div className="relative mx-auto max-w-7xl px-5 py-3 md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">서버와 함께 쓸 수 있어요</h2>
          <div className="mt-5 grid gap-3 md:mt-8 md:grid-cols-4 md:gap-4">
            {[
              { img: "/img/domains/hero.webp", title: "Audest Domains", text: "도메인을 사고 DNS, 메일, 보안을 한 화면에서 관리해요.", href: domainUrl("/about/domains"), go: "도메인 알아보기" },
              { img: "/img/domains/bucket.webp", title: "S3 Storage", text: "S3와 호환되는 파일 저장소예요.", href: "/about/storage", go: "저장소 알아보기" },
              { img: "/img/apps.webp", title: "Audest Business", text: "팀원과 서버를 함께 관리해요. 회사는 SSO와 접속 제한도 쓸 수 있어요.", href: businessUrl("/about/business"), go: "기업 기능 알아보기" },
              { img: "/img/discord-bot.webp", title: "디스코드에서 관리", text: "디스코드 채팅창에서 서버를 켜고 끄고, 콘솔 명령과 백업까지 할 수 있어요.", href: "/docs/discord-manage", go: "사용 방법 보기" },
            ].map((x) => (
              <a key={x.title} href={x.href} className="reveal group flex items-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:-translate-y-1 hover:border-white/25 md:block md:rounded-3xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async" src={x.img} alt="" className="h-[12svh] w-[30vw] shrink-0 object-cover md:h-[clamp(120px,22vh,260px)] md:w-full" />
                <div className="px-4 py-3 md:px-6 md:py-5"><h3 className="text-base font-bold md:text-xl">{x.title}</h3><p className="mt-1 text-xs text-muted md:text-sm">{x.text}</p><span className="mt-2 inline-block text-xs font-semibold text-[#c4b5fd] md:mt-4 md:text-sm">{x.go} →</span></div>
              </a>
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
            &ldquo;무료임에도 RAM 2GB와 넉넉한 저장 공간을 제공한다는 점이 정말 좋습니다. 아마 사양으로는 우리나라에서 가장 많이 주는것 같네요. 마크서버는 물론이고 디스코드봇도 돌릴 수 있어서 정말 편합니다. 관리패널도 다른곳들과는 다르게 쉽고 편해서 초보인 저도 쉽게 시작할 수 있었습니다&rdquo;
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

      {/* 지금 시작 */}
      <section className="relative min-h-[80vh] overflow-hidden border-t border-white/5">
        <div className="planet-wrap"><div className="planet warm" /></div>
        <div className="relative mx-auto max-w-5xl px-5 py-3 text-center md:py-10">
          <h2 className="reveal fp-h-xl font-extrabold tracking-tight"><span className="text-grad">고민하지 말고</span><br /><span className="text-grad-accent">시작해 보세요.</span></h2>
          <div className="reveal mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href={free} className="rounded-full bg-white px-10 py-4 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5">{cta ?? "무료로 시작"}</Link>
          </div>
          {live && (
            <div className="reveal mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-3">
              {([[live.running, "지금 돌아가는 서버"], [live.created, "지금까지 만든 서버"], [live.users, "가입한 사람"]] as const).map(([n, l]) => (
                <div key={l} className="rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-4"><div className="text-2xl font-extrabold md:text-3xl"><CountUp to={n} /></div><div className="mt-1 text-xs text-muted md:text-sm">{l}</div></div>
              ))}
            </div>
          )}
          <div className="reveal mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-white/60"><a href="/showcase" className="hover:text-white">서버 둘러보기 →</a><a href="/reviews" className="hover:text-white">이용 후기 →</a></div>
          <div className="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-white/40"><a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">디스코드</a><a href="/shield">Audefend</a><a href="/tools">무료 도구</a><a href="/notice">공지사항</a><a href="/blog">블로그</a><a href="/brand">브랜드 키트</a><a href={statusUrl("/")}>서비스 상태</a><a href="/faq">자주 묻는 질문</a><a href="/docs">사용 가이드</a><a href="/support">고객지원</a>{LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>)}<span>© {new Date().getFullYear()} 버내호스팅</span></div>
          <p className="mt-3 text-xs text-white/40">{COMPANY_LINE}</p>
        </div>
      </section>
      </FullPage>
    </Shell>
  );
}
