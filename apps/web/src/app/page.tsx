import Link from "next/link";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { poolPrices } from "@aude/core/pools";
import { publicReviews } from "@aude/core/reviews";
import { subdomainBases } from "@aude/core/cloudflare";
import { Shell } from "@/components/Shell";
import { DISCORD_URL } from "@/components/Discord";
import { ModelSpin } from "@/components/ModelSpin";
import { VoxelStage } from "@/components/VoxelStage";
import { Typing } from "@/components/Typing";
import { AiChatDemo } from "@/components/AiChatDemo";
import { PoolDemo } from "@/components/PoolDemo";
import { FullPage } from "@/components/FullPage";
import { CountUp } from "@/components/CountUp";
import { getLocale } from "@/lib/locale";
import { COMPANY_LINE } from "@/lib/company";
import { LEGAL_DOCS } from "@/lib/legal";
import { tr } from "@/lib/i18n";
import type { Preset } from "@/lib/voxels";

export const dynamic = "force-dynamic";

// public/img/<name>.(webp|jpg|png) 가 있으면 사진을, 없으면 복셀 장면을 보여줍니다.
function video(name: string) {
  return existsSync(join(process.cwd(), "public", "video", `${name}.mp4`)) ? `/video/${name}.mp4` : null;
}
function photo(name: string) {
  for (const ext of ["webp", "jpg", "jpeg", "png"]) if (existsSync(join(process.cwd(), "public", "img", `${name}.${ext}`))) return `/img/${name}.${ext}`;
  return null;
}

const ROWS: { slug: string; href: string; title: string; line: string; preset: Preset; seed?: number }[] = [
  { slug: "minecraft", href: "/servers?new=MINECRAFT", title: "마인크래프트", line: "PC · 모바일 모두 접속, 모드와 플러그인은 클릭 한 번.", preset: "island", seed: 3 },
  { slug: "discord-bot", href: "/servers?new=DISCORD_BOT", title: "디스코드 · 텔레그램 봇", line: "내 컴퓨터를 꺼도 봇은 24시간 깨어 있어요.", preset: "robot" },
  { slug: "database", href: "/servers?new=DATABASE", title: "데이터베이스", line: "MySQL, PostgreSQL, Redis.", preset: "rack" },
  { slug: "vps", href: "/servers?new=GENERAL", title: "가상 컴퓨터", line: "나만 쓰는 컴퓨터 한 대, 원하는 프로그램 마음껏.", preset: "rack" },
  { slug: "apps", href: "/servers?new=APP", title: "웹사이트 · 앱", line: "만든 사이트나 앱을 인터넷에 바로 띄워요.", preset: "rack" },
  { slug: "games", href: "/servers?new=GAME", title: "게임 서버", line: "Terraria, Valheim 등 다른 게임.", preset: "island", seed: 5 },
];

const FEATURES = [
  ["1분 안에 시작", "주문 즉시 서버가 만들어지고 바로 켜집니다."],
  ["웹 콘솔", "켜기, 끄기, 명령 입력을 한 화면에서."],
  ["파일 관리", "올리고, 고치고, 내려받기까지 브라우저에서."],
  ["자동 백업", "정해둔 시간에 저장하고 클릭 한 번에 복원."],
  ["코드 자동 반영", "코드를 고치면 서버에도 알아서 반영돼요."],
  ["내 주소", "krl.kr · mine.pub 무료 주소, 자물쇠 보안까지 자동."],
  ["공격 자동 차단", "모든 서버 기본 제공, 마인크래프트는 봇 접속까지 막아요."],
  ["자동 복구", "서버가 멈추면 스스로 다시 켜고 알려줍니다."],
  ["DB 무제한", "데이터 저장 공간은 개수 제한 없이 만들어요."],
  ["친구와 함께 관리", "초대하고 역할별로 권한을 나눠요."],
  ["AI 도우미", "모르는 건 물어보면 대신 해줘요."],
];

const PAGES = ["시작", "무료 서버", "공격 차단", "사양 구매", "상품", "AI", "도메인", "Aude Link", "기능", "요금제", "후기", "디스코드", "지금 시작"];


const WORDS = ["무료 마인크래프트 서버", "24시간 디스코드 봇", "텔레그램 봇", "나만의 웹사이트", "말로 만드는 서버", "친구들과 함께 쓰는 서버"];


export default async function Home() {
  const locale = await getLocale();
  const L = (k: Parameters<typeof tr>[1]) => tr(locale, k);
  const price = poolPrices();
  const reviews = await publicReviews(6).catch(() => []);
  const bases = subdomainBases();
  const DOMAINS = (bases.length ? bases : ["krl.kr", "mine.pub"]).slice(0, 2);

  return (
    <Shell bare dark stars>
      <FullPage labels={PAGES}>
      {/* 히어로: 큰 헤드라인 + 패널 목업 */}
      <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
        <div className="earth-wrap"><div className="earth" /><div className="sunrise" /></div>
        <div className="relative mx-auto max-w-7xl px-5 pb-[30vh] pt-14 text-center md:pt-20">
          <h1 className="fade-up fp-h-xl font-extrabold tracking-tight">
            <span className="text-grad block">누구나 가능한</span>
            <span className="mt-1 block min-h-[2.3em] sm:min-h-[1.15em]"><Typing words={WORDS} className="text-grad-accent" /></span>
          </h1>
          <p className="fade-up mx-auto mt-7 max-w-2xl fp-lead leading-relaxed text-muted">결제하면 1분 안에 켜지고, 어려운 건 AI 도우미가 대신 해줍니다.</p>
          <div className="fade-up mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/order?mode=free&line=MINECRAFT" className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#05060a] transition hover:-translate-y-0.5 hover:bg-white/90">무료로 시작</Link>
            <a href="#plans" className="rounded-full border border-white/20 px-7 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">요금 보기</a>
          </div>
        </div>
      </section>

      {/* 무료 서버: 행성 지평선 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_45%,rgba(111,180,255,.12),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-3 md:py-10 text-center">
          <h2 className="reveal fp-h-xl font-extrabold tracking-tight">이제 <span className="text-[#8fc6ff]">무료로 쓸 수 있어요.</span></h2>
          <ModelSpin src="/models/island.glb?v=1" poster="/img/minecraft.png" className="reveal mx-auto h-[24svh] w-full max-w-xl md:h-[32vh]" />
          <div className="reveal mx-auto mt-2 grid max-w-5xl grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:divide-x md:divide-white/10">
            {([["메모리", 4096, "MB"], ["저장공간", 20480, "MB"], ["가동", "24/7", ""], ["시작 비용", 0, "원"]] as const).map(([a, b, unit]) => (
              <div key={a} className="min-w-0 px-2"><div className="text-sm tracking-widest text-white/50">{a}</div>
                <div className="mt-3 whitespace-nowrap text-[clamp(1.3rem,min(2.6vw,5.5vh),2.8rem)] font-extrabold leading-none">
                  {typeof b === "number" ? <><CountUp to={b} /><span className="ml-1 text-[0.5em] font-bold text-white/60">{unit}</span></> : b}
                </div>
              </div>
            ))}
          </div>
          <div className="reveal mt-6 flex items-center justify-center gap-4 md:mt-10">
            <Link href="/order?mode=free&line=MINECRAFT" className="rounded-xl bg-[#a9d4ff] px-9 py-4 text-base font-semibold text-[#05060a] transition hover:bg-[#c4e2ff]">무료 마인크래프트 서버 받기 ↓</Link>
          </div>
        </div>
      </section>

      {/* DDoS 방어 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_50%_100%,rgba(110,231,160,.10),transparent)]" />
        <div className="relative mx-auto max-w-7xl px-5 py-3 md:py-10">
          <div className="reveal text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/shield/hero.webp" alt="" className="mx-auto mb-1 h-[11svh] w-auto [mask-image:radial-gradient(closest-side,#000_70%,transparent)] md:mb-2 md:h-[26vh]" />
            <h2 className="fp-h font-extrabold tracking-tight">공격이 와도<br /><span className="text-[#6ee7a0]">서버는 켜져 있어요.</span></h2>
            <Link href="/about/shield" className="mt-5 inline-block rounded-full border border-[#6ee7a0]/40 px-7 py-3 md:mt-8 text-sm font-semibold text-[#6ee7a0] transition hover:bg-[#6ee7a0] hover:text-[#05060a]">Aude Shield 자세히 →</Link>
          </div>
          <div className="mt-8 grid gap-3 md:mt-14 md:grid-cols-3 md:gap-6">
            {[
              ["01", "대량 공격 차단", "엄청난 양의 데이터를 쏟아붓는 공격을 서버에 닿기 전에 막아요.", "모든 서버"],
              ["02", "접속 보호", "접속을 일부러 붙잡아 두는 공격을 걸러내서, 진짜 사용자는 그대로 들어와요.", "모든 서버"],
              ["03", "봇 접속 차단", "봇 수백 개가 한꺼번에 들어오거나 서버 목록 새로고침을 마구 보내는 공격을 막아요.", "마인크래프트"],
            ].map(([lv, name, , who], i) => (
              <div key={lv} className={`reveal relative overflow-hidden rounded-2xl border p-4 md:rounded-3xl md:p-9 lg:p-10 ${i === 2 ? "border-[#6ee7a0]/40 bg-[#6ee7a0]/[0.06]" : "border-white/10 bg-white/[0.03]"}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-xl font-extrabold md:text-6xl ${i === 2 ? "text-[#6ee7a0]" : "text-white"}`}>{lv}</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${i === 2 ? "bg-[#6ee7a0] text-[#05060a]" : "border border-white/15 text-white/70"}`}>{who}</span>
                </div>
                <h3 className="mt-0.5 text-lg font-bold md:mt-7 md:text-2xl">{name}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 사양 구매 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto grid max-w-7xl items-center gap-6 px-5 py-3 md:py-10 lg:grid-cols-2 lg:gap-14">
          <div className="reveal">
            <h2 className="fp-h font-extrabold tracking-tight">사양을 사서<br /><span className="text-grad-accent">원하는 대로</span><br />나눠 쓰세요.</h2>
            <ul className="mt-10 hidden space-y-5 fp-lead text-muted md:block">
              <li className="flex gap-3"><span className="text-accent">●</span>필요한 크기만큼만 먼저 구매</li>
              <li className="flex gap-3"><span className="text-accent">●</span>마크, 봇, 웹사이트까지 한 사양 안에서 여러 서버 운영</li>
              <li className="flex gap-3"><span className="text-accent">●</span>서버마다 크기를 자유롭게 배분하고 언제든 다시 조정</li>
              <li className="flex gap-3"><span className="text-accent">●</span>친구와 최대 10명까지 사양을 공유해 함께 쓰기</li>
            </ul>
            <Link href="/order?mode=pool" className="mt-6 inline-block md:mt-12 rounded-full bg-white px-9 py-4 text-base font-semibold text-[#05060a] transition hover:-translate-y-0.5">사양 구매하기 →</Link>
          </div>
          <div className="reveal"><PoolDemo /></div>
        </div>
      </section>

      {/* 상품 */}
      <section className="relative border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-5">
          <h2 className="reveal fp-h font-extrabold tracking-tight">원하는 서버를 골라 보세요.</h2>
          <div className="mt-5 grid grid-cols-2 gap-3 md:mt-8 md:gap-4 lg:grid-cols-3">
            {ROWS.map((r) => (
              <Link key={r.slug} href={r.href} className="reveal group block overflow-hidden rounded-2xl border md:rounded-3xl border-white/10 bg-white/[0.03] transition hover:-translate-y-1 hover:border-white/25">
                <div className="overflow-hidden bg-[#0b0d14]">
                  {photo(r.slug) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo(r.slug)!} alt={r.title} className="h-[12svh] w-full object-cover transition duration-500 group-hover:scale-[1.05] md:h-[clamp(120px,17vh,300px)]" />
                  ) : (
                    <VoxelStage preset={r.preset} seed={r.seed} className="pointer-events-none h-[12svh] w-full md:h-[clamp(120px,17vh,300px)]" />
                  )}
                </div>
                <div className="flex items-start justify-between gap-4 px-3 py-2.5 md:px-6 md:py-4">
                  <h3 className="truncate text-sm font-bold md:text-xl">{r.title}</h3>
                  <span className="hidden text-lg text-muted md:inline transition group-hover:translate-x-1 group-hover:text-accent">↗</span>
                </div>
              </Link>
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
              <li className="flex gap-3"><span className="text-accent">●</span>삭제처럼 위험한 작업은 반드시 승인을 받고 실행</li>
            </ul>
          </div>
          <div className="reveal rounded-3xl border border-white/10 bg-white/[0.03] shadow-[0_30px_80px_-30px_rgba(111,180,255,.3)]">
            <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3 text-xs text-white/50"><i className="h-2.5 w-2.5 rounded-full bg-[#6ee7a0]" />Aude AI 도우미 · 온라인</div>
            <AiChatDemo />
          </div>
        </div>
      </section>

      {video("intro") && (
        <section className="border-t border-white/5"><div className="mx-auto max-w-7xl px-5 py-20"><video src={video("intro")!} autoPlay muted loop playsInline className="w-full rounded-3xl" /></div></section>
      )}

      {/* 도메인 */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_20%_50%,rgba(167,139,250,.14),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 py-3 md:py-10 lg:grid-cols-2">
          <div className="reveal">
            <h2 className="fp-h font-extrabold tracking-tight">숫자 대신<br /><span className="text-grad-accent">기억하기 쉬운 주소로 접속해요.</span></h2>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/landing/domain.webp" alt="" className="mx-auto mt-3 h-[15svh] w-auto [mask-image:radial-gradient(closest-side,#000_72%,transparent)] md:hidden" />
            <ul className="mt-10 hidden space-y-5 fp-lead text-muted md:block">
              <li className="flex gap-3"><span className="text-accent">●</span>{DOMAINS.map((d) => `*.${d}`).join(" · ")} 무료</li>
              <li className="flex gap-3"><span className="text-accent">●</span>마인크래프트도 주소만 입력하면 바로 접속</li>
              <li className="flex gap-3"><span className="text-accent">●</span>갖고 있는 내 주소도 연결, 보안은 자동</li>
            </ul>
          </div>
          <div className="reveal space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/landing/domain.webp" alt="" className="mx-auto hidden h-[30vh] w-auto [mask-image:radial-gradient(closest-side,#000_72%,transparent)] md:block" />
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

      {/* Aude Link */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(50%_55%_at_80%_50%,rgba(110,231,160,.10),transparent)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-6 px-5 py-3 md:py-10 lg:grid-cols-2 lg:gap-14">
          <div className="reveal">
            <h2 className="fp-h font-extrabold tracking-tight">내 컴퓨터 서버도<br /><span className="text-[#6ee7a0]">주소 하나로 열 수 있어요.</span></h2>
            <p className="mt-7 fp-lead text-muted"><b className="text-white">Aude Link</b> 터널링으로 게임 · 웹 · 봇을 바로 열어요. 공유기 설정은 필요 없어요.</p>
            <ModelSpin src="/models/link.glb?v=1" poster="/img/link/hero.webp" className="mx-auto mt-4 h-[30svh] w-full max-w-md lg:hidden" />
            <Link href="/tunnels" className="mt-4 inline-block rounded-full bg-white px-9 py-4 text-base font-semibold text-[#05060a] transition hover:-translate-y-0.5 md:mt-8">무료로 열기 →</Link>
          </div>
          <ModelSpin src="/models/link.glb?v=1" poster="/img/link/hero.webp" className="reveal mx-auto hidden h-[56vh] w-full max-w-xl lg:block" />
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

      {/* 요금제 */}
      <section id="plans" className="relative scroll-mt-20 border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-3 md:py-10">
          <div className="flex items-end justify-between gap-3">
            <h2 className="reveal fp-h font-extrabold tracking-tight">{L("landing.plans")}</h2>
            <Link href="/pricing" className="mb-1 text-sm font-semibold text-muted hover:text-white md:hidden">전체 보기 →</Link>
          </div>
          <div className="mt-4 grid gap-3 md:mt-10 md:gap-4 lg:grid-cols-[1.1fr_1fr]">
            {/* 무료 (크게) */}
            <div className="reveal relative flex flex-col overflow-hidden rounded-3xl border border-[#8fc6ff]/50 bg-[radial-gradient(80%_120%_at_0%_0%,rgba(143,198,255,.22),rgba(143,198,255,.04))] p-5 md:p-9">
              <div className="flex items-center gap-2"><span className="text-lg font-bold text-[#8fc6ff] md:text-xl">무료 서버</span><span className="rounded-full bg-[#8fc6ff] px-2.5 py-0.5 text-xs font-bold text-[#05060a]">추천</span></div>
              <div className="mt-1 text-5xl font-extrabold leading-none md:mt-2 md:text-7xl">0원</div>
              <div className="mt-1 text-xs text-muted md:mt-2 md:text-base">7일마다 버튼 한 번으로 연장</div>
              <ul className="mt-3 grid grid-cols-2 gap-1.5 text-sm text-white/85 md:mt-7 md:gap-2 md:text-base">
                {["메모리 4 GB", "저장공간 20 GB", "공격 차단", "무료 주소", "자동 백업", "AI 도우미"].map((x, i) => <li key={x} className={`items-center gap-2 ${i >= 4 ? "hidden md:flex" : "flex"}`}><span className="text-[#6ee7a0]">✓</span>{x}</li>)}
              </ul>
              <Link href="/order?mode=free&line=MINECRAFT" className="mt-3 rounded-full bg-[#a9d4ff] py-2.5 text-center text-base font-bold text-[#05060a] transition hover:bg-[#c4e2ff] md:mt-auto md:py-4 md:text-lg">무료로 시작</Link>
            </div>
            {/* 유료: 간단하게 3개 */}
            <div className="reveal flex flex-col gap-2 md:gap-3">
              {([[4, "가볍게"], [8, "여럿이 함께"], [16, "모드 · 큰 월드"]] as const).map(([gb, line]) => (
                <Link key={gb} href={`/order?mode=pool&ram=${gb}`} className="group flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-2 transition hover:border-accent/60 md:px-7 md:py-6">
                  <span className="text-2xl font-extrabold md:text-3xl">{gb}GB</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted md:text-base">{line}</span>
                  <span className="text-right"><b className="block text-xl md:text-2xl">{(gb * (price.ramPerGbKrw + price.cpuPer100Krw)).toLocaleString()}원</b><span className="text-xs text-muted">30일</span></span>
                </Link>
              ))}
              <Link href="/pricing" className="hidden py-2 text-center text-sm font-semibold text-muted hover:text-white md:block">전체 요금제 보기 →</Link>
            </div>
          </div>
        </div>
      </section>

      {/* 이용 후기 (실제 이용자가 남긴 것만) */}
      <section className="relative overflow-hidden border-t border-white/5">
        <div className="mx-auto max-w-7xl px-5 py-3 md:py-10">
          <h2 className="reveal fp-h font-extrabold tracking-tight">써 본 사람들의 이야기</h2>
          {reviews.length === 0 ? (
            <div className="reveal mt-8 rounded-3xl border border-dashed border-white/15 p-8 text-center md:p-12">
              <div className="text-xl font-bold md:text-2xl">아직 후기가 없어요.</div>
              <p className="mt-2 text-muted">무료로 써 보고 첫 후기를 남겨 주세요.</p>
              <Link href="/order?mode=free&line=MINECRAFT" className="mt-6 inline-block rounded-full bg-white px-8 py-3.5 text-base font-bold text-[#05060a]">무료로 시작</Link>
            </div>
          ) : (
            <div className="mt-6 grid gap-3 md:mt-10 md:grid-cols-3 md:gap-4">
              {reviews.slice(0, 6).map((r, i) => (
                <figure key={r.id} className={`reveal flex flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-5 md:p-7 ${i >= 3 ? "hidden md:flex" : ""}`}>
                  <div className="text-[#ffd166]">{"★".repeat(r.rating)}<span className="text-white/15">{"★".repeat(5 - r.rating)}</span></div>
                  <blockquote className="mt-3 line-clamp-4 flex-1 text-base leading-relaxed text-white/90 md:text-lg">&ldquo;{r.body}&rdquo;</blockquote>
                  <figcaption className="mt-4 text-sm text-muted">{r.name}{r.label ? ` · ${r.label}` : ""}</figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 디스코드 */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(55%_55%_at_50%_45%,rgba(88,101,242,.28),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-3 md:py-10 text-center">
          <div className="reveal mx-auto grid h-[clamp(6rem,17vh,10rem)] w-[clamp(6rem,17vh,10rem)] place-items-center rounded-[2rem] bg-[#5865F2] text-white shadow-[0_30px_90px_-10px_rgba(88,101,242,.7)]">
            <svg viewBox="0 0 24 24" className="h-[clamp(3rem,8vh,5rem)] w-[clamp(3rem,8vh,5rem)]" fill="currentColor" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189z"/></svg>
          </div>
          <h2 className="reveal mt-12 fp-h-xl font-extrabold tracking-tight">디스코드 서버에<br /><span className="text-[#8d97ff]">가입하세요</span></h2>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="reveal mt-12 inline-block rounded-2xl bg-[#5865F2] px-12 py-5 text-lg font-bold text-white shadow-lg shadow-[#5865F2]/40 transition hover:-translate-y-1">디스코드 가입하기 →</a>
        </div>
      </section>

      {/* 마지막 */}
      <section className="relative min-h-[80vh] overflow-hidden border-t border-white/5">
        <div className="planet-wrap"><div className="planet warm" /></div>
        <div className="relative mx-auto max-w-7xl px-5 py-3 md:py-10 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/landing/start.webp" alt="" className="reveal mx-auto h-[26svh] w-auto [mask-image:radial-gradient(closest-side,#000_72%,transparent)] md:h-[34vh]" />
          <h2 className="reveal fp-h-xl font-extrabold tracking-tight"><span className="text-grad">지금 시작하세요.</span></h2>
          <Link href="/register" className="mt-12 inline-block rounded-full bg-white px-12 py-5 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5">무료로 시작</Link>
          <div className="mt-16 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-white/40">{LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>)}<span>© 2026 Aude Host</span></div>
          <p className="mt-4 text-xs text-white/40">{COMPANY_LINE}</p>
        </div>
      </section>
      </FullPage>
    </Shell>
  );
}
