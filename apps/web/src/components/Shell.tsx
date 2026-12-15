import Link from "next/link";
import { headers } from "next/headers";
import { db, t, eq, and, lte, or, isNull, gt } from "@aude/db";
import { getUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { tr } from "@/lib/i18n";
import { HeaderActions } from "./HeaderActions";
import { QuickSearch } from "./QuickSearch";
import { Logo } from "./Logo";
import { Stars } from "./Stars";
import { SideNav, type SideItem } from "./SideNav";
import { MobileMenu } from "./MobileMenu";
import { DISCORD_URL, DiscordIcon } from "./Discord";
import { COMPANY_LINE } from "@/lib/company";
import { appUrl, accountsUrl, domainUrl, businessUrl } from "@aude/core/env";
import { LEGAL_DOCS } from "@/lib/legal";
import { PageHero, type Hero } from "./PageHero";

async function announcements() {
  try {
    const now = new Date();
    return await db.select().from(t.announcements).where(and(eq(t.announcements.active, true), lte(t.announcements.startsAt, now), or(isNull(t.announcements.endsAt), gt(t.announcements.endsAt, now))));
  } catch { return []; }
}

/** 주소를 따로 쓰는 서비스 */
const PRODUCT = [
  { env: "ACCOUNTS_URL", tag: "Accounts", home: "/account" },
  { env: "DOMAIN_URL", tag: "Domains", home: "/domains" },
  { env: "BUSINESS_URL", tag: "Business", home: "/workspaces" },
] as const;

/** 지금 보는 곳이 audest.kr(로그인 없이 보는 곳)인지. MARKETING_URL 이 없으면 한 곳에서 전부 */
async function site() {
  const mk = process.env.MARKETING_URL, app = process.env.APP_URL ?? "";
  if (!mk) return { split: false, product: null, pub: false, app: "", home: "/" };
  let mkHost = ""; try { mkHost = new URL(mk).host.toLowerCase(); } catch { /* 잘못된 값 */ }
  const host = ((await headers()).get("host") ?? "").toLowerCase();
  const [h, port] = host.split(":");
  // 개발 중 같은 와이파이의 기기가 IP 로 들어온 경우: 포트로 나누고 링크도 그 IP 로
  if (process.env.NODE_ENV !== "production" && /^\d{1,3}(\.\d{1,3}){3}$/.test(h ?? "")) {
    let mkPort = "", appUrl = app; try { mkPort = new URL(mk).port; const u = new URL(app); u.hostname = h!; appUrl = u.toString(); } catch { /* 잘못된 값 */ }
    let home = mk; try { const m = new URL(mk); m.hostname = h!; home = m.toString(); } catch { /* 잘못된 값 */ }
    return { split: true, product: null, pub: port === mkPort, app: appUrl.replace(/\/$/, ""), home: home.replace(/\/$/, "") || "/" };
  }
  const h2 = await headers();
  const product = PRODUCT.find((p) => { try { const u = process.env[p.env]; return !!u && [host, host.split(":")[0]].includes(new URL(u).host.toLowerCase()); } catch { return false; } }) ?? null;
  return { split: true, product, pub: h2.get("x-aude-pub") === "1" || host === mkHost || host.split(":")[0] === mkHost, app: app.replace(/\/$/, ""), home: mk.replace(/\/$/, "") || "/" };
}

export async function Shell({ children, wide, bare, dark = true, stars = false, hero }: { children: React.ReactNode; wide?: boolean; bare?: boolean; dark?: boolean; stars?: boolean; hero?: Hero }) {
  const [user, locale, ann, where] = await Promise.all([getUser().catch(() => null), getLocale(), announcements(), site()]);
  const L = (k: Parameters<typeof tr>[1]) => tr(locale, k);
  // 위 메뉴는 6개. 자주 묻는 질문 · 블로그 · 서비스 상태는 아래(footer)에
  const pubNav = [{ href: "/shield", label: "Audefend" }, { href: "/pricing", label: "요금제" }, { href: "/showcase", label: "서버 둘러보기" }, { href: "/tools", label: "무료 도구" }, { href: "/docs", label: "가이드" }, { href: "/reviews", label: "후기" }];
  const actions = <HeaderActions user={user ? { name: user.name, points: user.points, verified: !!user.emailVerifiedAt, avatar: user.avatar } : null} locale={locale} labels={{ login: L("nav.login"), register: L("nav.register"), logout: L("nav.logout"), account: L("nav.account") }} />;

  // dash.audest.kr: 관리 화면. 위에는 로고 · 계정만, 메뉴는 왼쪽 세로로
  if (where.split && !where.pub && user) {
    // 지금 서비스의 화면은 상대 주소(메뉴 표시가 켜지게), 다른 서비스는 전체 주소로
    const here = where.product?.env;
    const dash = (p: string) => (here ? appUrl(p) : p);
    const account: SideItem = { href: here === "ACCOUNTS_URL" ? "/account" : accountsUrl("/account"), label: L("nav.account"), icon: "user" };
    const domains: SideItem = { href: here === "DOMAIN_URL" ? "/domains" : domainUrl("/domains"), label: "도메인", icon: "dns" };
    const team: SideItem = { href: here === "BUSINESS_URL" ? "/workspaces" : businessUrl("/workspaces"), label: "워크스페이스", icon: "team" };
    const servers: SideItem = { href: dash("/dashboard"), label: here ? "서버 대시보드" : L("nav.dashboard"), icon: "home" };
    const help: SideItem = { href: dash("/support"), label: L("nav.support"), icon: "help" };
    const items: SideItem[] = here === "ACCOUNTS_URL" ? [account, servers, domains, team, help] : here === "DOMAIN_URL" ? [domains, servers, team, account, help] : here === "BUSINESS_URL" ? [team, domains, servers, account, help] : [
      servers,
      { href: "/servers", label: "내 서버", icon: "servers" },
      { href: "/order", label: L("nav.order"), icon: "cart" },
      domains,
      { href: "/sites", label: L("nav.sites"), icon: "globe" },
      team,
      { href: "/points", label: L("nav.points"), icon: "coin" },
      { href: "/event", label: "이벤트", icon: "gift" },
      { href: "/advisor", label: "AI 서버 상담", icon: "sparkles" },
      help,
      account,
      ...(user.role === "ADMIN" ? [{ href: "/admin", label: L("nav.admin"), icon: "admin" as const, warn: true }] : []),
    ];
    return (
      <div className={`relative flex min-h-screen flex-col ${dark ? "theme-dark" : ""}`}>
        {ann.map((a) => <div key={a.id} className={a.level === "danger" ? "bg-bad px-4 py-2 text-center text-sm text-white" : a.level === "warning" ? "bg-warn px-4 py-2 text-center text-sm text-white" : "bg-brand px-4 py-2 text-center text-sm text-white"}>{a.message}</div>)}
        <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur">
          <div className="flex h-14 items-center gap-4 px-5">
            <Link href={where.product?.home ?? "/dashboard"} className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><Logo size={24} />Audest <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-muted">{where.product?.tag ?? "Dash"}</span></Link>
            <div className="ml-auto flex items-center gap-3">
              <QuickSearch />
              <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="디스코드" className="flex items-center gap-2 rounded-full px-2.5 py-1.5 text-sm font-semibold text-muted transition hover:text-[#8d97ff]"><DiscordIcon className="h-5 w-5" /><span className="hidden lg:inline">디스코드</span></a>
              {actions}
            </div>
          </div>
        </header>
        {!user.emailVerifiedAt && <div className="border-b border-line bg-panel2 px-4 py-2 text-center text-sm text-warn">이메일 인증이 필요해요. <Link href="/account" className="underline">다시 보내기</Link></div>}
        <div className="flex flex-1 flex-col md:flex-row">
          <aside className="sticky top-14 z-30 border-b border-line bg-bg/90 px-3 py-2 backdrop-blur md:h-[calc(100vh-3.5rem)] md:w-56 md:shrink-0 md:overflow-y-auto md:border-b-0 md:border-r md:bg-transparent md:px-3 md:py-5 lg:w-64 lg:px-4">
            <SideNav items={items} discord={DISCORD_URL} />
          </aside>
          <div className="min-w-0 flex-1">
            {hero && <div className="relative"><PageHero {...hero} /></div>}
            <main className={`page-in relative ${bare ? "" : `mx-auto w-full max-w-6xl px-5 ${hero ? "py-12" : "py-10"}`}`}>{children}</main>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative flex min-h-screen flex-col ${dark ? "theme-dark" : ""}`}>
      {dark && stars && <Stars />}
      {ann.map((a) => <div key={a.id} className={a.level === "danger" ? "bg-bad px-4 py-2 text-center text-sm text-white" : a.level === "warning" ? "bg-warn px-4 py-2 text-center text-sm text-white" : "bg-brand px-4 py-2 text-center text-sm text-white"}>{a.message}</div>)}
      <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur">
        <div className="relative mx-auto flex h-16 max-w-6xl items-center gap-4 px-5 md:gap-8">
          {/* 로그인 전 dash 화면에서는 로고가 audest.kr 로 */}
          <a href={where.pub || user ? "/" : where.home} className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-semibold tracking-tight"><Logo size={26} />Audest</a>
          {where.pub ? (
            // audest.kr: 소개 메뉴만. 관리는 dash 로
            <>
              <nav className="hidden min-w-0 flex-1 items-center gap-6 whitespace-nowrap text-sm text-muted md:flex">
                {pubNav.map((i) => <Link key={i.href} href={i.href} className="hover:text-white">{i.label}</Link>)}
              </nav>
              <div className="ml-auto flex items-center gap-2 text-sm">
                <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="디스코드" className="hidden items-center gap-2 rounded-full px-3 py-2 font-semibold text-muted transition hover:text-[#8d97ff] sm:flex"><DiscordIcon className="h-5 w-5" /><span className="hidden lg:inline">디스코드</span></a>
                {user ? (
                  <a href={`${where.app}/dashboard`} className="whitespace-nowrap rounded-full bg-white px-4 py-2 font-semibold text-[#05060a] hover:bg-white/90 sm:px-5">대시보드</a>
                ) : (<>
                  <a href={`${where.app}/login`} className="whitespace-nowrap rounded-full px-3 py-2 font-semibold text-muted hover:text-white sm:px-4">{L("nav.login")}</a>
                  <a href={`${where.app}/register`} className="whitespace-nowrap rounded-full bg-white px-4 py-2 font-semibold text-[#05060a] hover:bg-white/90 sm:px-5">무료로 시작</a>
                </>)}
                <MobileMenu items={[...pubNav, { href: DISCORD_URL, label: "디스코드" }]} />
              </div>
            </>
          ) : (<>
          <nav className="hidden min-w-0 flex-1 items-center gap-5 overflow-x-auto whitespace-nowrap text-sm text-muted [scrollbar-width:none] md:flex">
            {user && <Link href="/dashboard" className="hover:text-white">{L("nav.dashboard")}</Link>}
            {user && <Link href="/order" className="hover:text-white">{L("nav.order")}</Link>}
            {user && <Link href="/servers" className="hover:text-white">내 서버</Link>}
            {user && <Link href="/points" className="hover:text-white">{L("nav.points")}</Link>}
            {user && <Link href="/sites" className="hover:text-white">{L("nav.sites")}</Link>}
            {!where.split && <Link href="/blog" className="hover:text-white">{L("nav.blog")}</Link>}
            {!stars && <Link href="/support" className="hover:text-white">{L("nav.support")}</Link>}
            {user?.role === "ADMIN" && <Link href="/admin" className="text-warn hover:text-white">{L("nav.admin")}</Link>}
          </nav>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="디스코드" className="text-muted transition hover:text-[#8d97ff]"><DiscordIcon className="h-5 w-5" /></a>
          {actions}
          </>)}
        </div>
      </header>
      {user && !user.emailVerifiedAt && <div className="border-b border-line bg-panel2 px-4 py-2 text-center text-sm text-warn">이메일 인증이 필요해요. <Link href="/account" className="underline">다시 보내기</Link></div>}
      {hero && <div className="relative"><PageHero {...hero} /></div>}
      <main className={`page-in relative ${bare ? "flex-1" : `mx-auto w-full max-w-6xl flex-1 px-5 ${hero ? "py-12" : "py-10"}`}`}>{children}</main>
      <footer className="relative border-t border-line py-8 text-sm text-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5">
          <span>© {new Date().getFullYear()} Lab Audest</span>
          <div className="flex flex-wrap gap-5">
            <Link href="/support">고객지원</Link><a href="/shield">Audefend</a><a href="/showcase">서버 둘러보기</a><a href="/tools">무료 도구</a><a href="/blog">블로그</a><a href="/status">서비스 상태</a><a href="/reviews">이용 후기</a><a href="/about">Audest 소개</a><a href={businessUrl("/")}>Audest Business</a><a href={domainUrl("/")}>Audest Domains</a><a href="/about/cloudflare">Cloudflare vs Audest</a><a href="/advisor">AI 서버 상담</a><a href="/faq">자주 묻는 질문</a><a href="/docs">사용 가이드</a>{LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`} className={d.slug === "privacy" ? "font-semibold text-white/80" : ""}>{d.title}</Link>)}
          </div>
        </div>
        <p className="mx-auto mt-4 max-w-6xl px-5 text-xs leading-relaxed text-muted/80">{COMPANY_LINE}</p>
      </footer>
    </div>
  );
}
