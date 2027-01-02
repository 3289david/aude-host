import { redirect } from "next/navigation";
import Link from "next/link";
import { headers } from "next/headers";
import { db, t, eq, and, lte, or, isNull, gt } from "@aude/db";
import { getUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { tr } from "@/lib/i18n";
import { HeaderActions } from "./HeaderActions";
import { SideAccount } from "./SideAccount";
import { Avatar } from "./Avatar";
import { Logo } from "./Logo";
import { Stars } from "./Stars";
import { SideNav, type SideItem } from "./SideNav";
import { MobileMenu } from "./MobileMenu";
import { DISCORD_URL, DiscordIcon } from "./Discord";
import { COMPANY_LINE } from "@/lib/company";
import { inEnterprise } from "@aude/core/workspaces";
import { workspaces } from "@/lib/ws";
import { appUrl, accountsUrl, domainUrl, businessUrl, docsUrl, statusUrl } from "@aude/core/env";
import { SITES, siteId, cameFrom } from "@/lib/where";
import { SiteSwitcher } from "./SiteSwitcher";
import { LEGAL_DOCS } from "@/lib/legal";
import { PageHero, type Hero } from "./PageHero";

async function announcements() {
  try {
    const now = new Date();
    return await db.select().from(t.announcements).where(and(eq(t.announcements.active, true), lte(t.announcements.startsAt, now), or(isNull(t.announcements.endsAt), gt(t.announcements.endsAt, now))));
  } catch { return []; }
}

/** 지금 보는 곳이 audest.kr(로그인 없이 보는 곳)인지. MARKETING_URL 이 없으면 한 곳에서 전부 */
async function site() {
  const mk = process.env.MARKETING_URL, app = process.env.APP_URL ?? "";
  if (!mk) return { split: false, pub: false, app: "", home: "/" };
  let mkHost = ""; try { mkHost = new URL(mk).host.toLowerCase(); } catch { /* 잘못된 값 */ }
  const host = ((await headers()).get("host") ?? "").toLowerCase();
  const [h, port] = host.split(":");
  // 개발 중 같은 와이파이의 기기가 IP 로 들어온 경우: 포트로 나누고 링크도 그 IP 로
  if (process.env.NODE_ENV !== "production" && /^\d{1,3}(\.\d{1,3}){3}$/.test(h ?? "")) {
    let mkPort = "", appUrl = app; try { mkPort = new URL(mk).port; const u = new URL(app); u.hostname = h!; appUrl = u.toString(); } catch { /* 잘못된 값 */ }
    let home = mk; try { const m = new URL(mk); m.hostname = h!; home = m.toString(); } catch { /* 잘못된 값 */ }
    return { split: true, pub: port === mkPort, app: appUrl.replace(/\/$/, ""), home: home.replace(/\/$/, "") || "/" };
  }
  const h2 = await headers();
  return { split: true, pub: h2.get("x-aude-pub") === "1" || host === mkHost || host.split(":")[0] === mkHost, app: app.replace(/\/$/, ""), home: mk.replace(/\/$/, "") || "/" };
}

/** 워크스페이스 안에 있는 화면들. 포인트, 주문 내역, 고객지원은 계정의 것이라 밖에 있다 */
const INSIDE = /^\/(dashboard|servers|order|storage|sites|domains|pools|event)(\/|$)/;

export async function Shell({ children, plain, wide, bare, nav, root, space, dark = true, stars = false, hero }: { children: React.ReactNode; /** 로그인처럼 메뉴가 필요 없는 화면 */ plain?: boolean; wide?: boolean; bare?: boolean; /** 왼쪽 메뉴를 이 화면의 것으로 바꾼다 */ nav?: SideItem[]; /** 워크스페이스를 고르는 화면 (아직 아무 데도 들어가지 않았다) */ root?: boolean; /** 워크스페이스의 첫 화면 */ space?: boolean; dark?: boolean; stars?: boolean; hero?: Hero }) {
  const [user, locale, ann, where, id, came] = await Promise.all([getUser().catch(() => null), getLocale(), announcements(), site(), siteId(), cameFrom()]);
  // 기업 화면은 계약한 회사의 멤버에게만 있다
  const corp = !!user && await inEnterprise(user.id).catch(() => false), from = came === "business" && !corp ? "servers" : came;
  const here = SITES[id], own = id === "domains" || id === "business" || id === "docs";
  const L = (k: Parameters<typeof tr>[1]) => tr(locale, k);
  // 위 메뉴는 5개까지 보이고, 나머지는 넓은 화면과 ☰ 메뉴에
  const pubNav = id === "domains" ? [{ href: "/#features", label: "기능" }, { href: "/#connect", label: "연결 방법" }, { href: "/#faq", label: "자주 묻는 질문" }, { href: docsUrl("/domains"), label: "가이드" }]
    : id === "business" ? [{ href: "/#features", label: "기능" }, { href: "/#identity", label: "서비스 로그인" }, { href: "/#contact", label: "도입 문의" }, { href: docsUrl("/workspaces"), label: "가이드" }]
    : id === "docs" ? [{ href: "/", label: "사용 가이드" }, { href: "/faq", label: "자주 묻는 질문" }, { href: docsUrl("/api"), label: "API" }]
    : [{ href: "/ai", label: "Audest AI" }, { href: "/shield", label: "Audefend" }, { href: "/about/storage", label: "S3 Storage" }, { href: "/pricing", label: "요금제" }, { href: docsUrl("/"), label: "가이드" }, { href: "/reviews", label: "후기" }, { href: "/blog", label: "블로그" }];
  const actions = <HeaderActions accountHref={where.split ? accountsUrl("/account") : "/account"} logoutHref={id === "servers" ? where.home : here.landing()} loginNext={where.split ? here.url(here.home) : here.home} user={user ? { name: user.name, points: user.points, verified: !!user.emailVerifiedAt, avatar: user.avatar } : null} locale={locale} labels={{ login: L("nav.login"), register: L("nav.register"), logout: L("nav.logout"), account: L("nav.account") }} />;

  const login = (p: "login" | "register") => accountsUrl(`/${p}${id === "domains" || id === "business" ? `?next=${encodeURIComponent(here.url(here.home))}` : ""}`);
  if (plain) return (
    <div className="theme-dark relative flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-5"><a href={where.home} className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><Logo size={26} />Audest</a></header>
      {hero && <div className="relative"><PageHero {...hero} /></div>}
      <main className="page-in relative mx-auto w-full max-w-6xl flex-1 px-5 py-10">{children}</main>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap gap-5 px-5 py-6 text-xs text-muted"><span>© {new Date().getFullYear()} 버내호스팅</span>{LEGAL_DOCS.map((d) => <a key={d.slug} href={`/legal/${d.slug}`}>{d.title}</a>)}</footer>
    </div>
  );

  // 관리 화면. 위에는 로고 · 계정만, 메뉴는 왼쪽 세로로
  if (where.split && !where.pub && user && id !== "docs") {
    // 메뉴에는 지금 서비스의 것만. 다른 서비스로는 로고 옆 전환 버튼으로만 간다
    const help: SideItem = { href: "/support", label: L("nav.support"), icon: "help" }, points: SideItem = { href: "/points", label: L("nav.points"), icon: "coin" };
    const items: SideItem[] = id === "account" ? [
      { href: SITES[from].url(SITES[from].home), label: `${SITES[from].tag}${from === "domains" ? "으로" : from === "business" ? " 화면으로" : "로"} 돌아가기`, icon: "back" },
      { href: "/account", label: L("nav.account"), icon: "user" }, help,
    ] : id === "domains" ? [
      { href: appUrl("/dashboard"), label: "홈", icon: "home" },
      { href: "/domains", label: "내 도메인", icon: "dns", not: ["/domains/mail", "/domains/new", "/domains/web"] },
      { href: "/domains/new", label: "도메인 사기", icon: "cart" },
      { href: "/domains?add=1", label: "가진 도메인 연결", icon: "globe" },
      { href: "/domains/mail", label: "메일", icon: "mail" },
      { href: "/domains/web", label: "웹호스팅", icon: "link" },
      points, help]
      : id === "business" ? [{ href: "/workspaces", label: "우리 회사", icon: "team" }, points, help] : [
      { href: "/dashboard", label: "홈", icon: "home" },
      { href: "/servers", label: "내 서버", icon: "servers" },
      { href: "/order", label: L("nav.order"), icon: "cart" },
      { href: "/storage", label: "S3 Storage", icon: "box" },
      { href: "/sites", label: L("nav.sites"), icon: "globe" },
      { href: "/phone", label: "원격 관리", icon: "phone" },
      points,
      { href: "/event", label: "이벤트", icon: "gift" },
      help,
      ...(user.role === "ADMIN" ? [{ href: "/admin", label: L("nav.admin"), icon: "admin" as const, warn: true }] : []),
    ];
    // 워크스페이스가 맨 위에 있고, 서버와 도메인은 그 안에 있다. 고르지 않았으면 개인용으로 연다
    const inside = id === "servers" || id === "domains", ws = inside ? await workspaces(user.id).catch(() => null) : null, at = (await headers()).get("x-aude-at") ?? "";
    const menu: SideItem[] = space && ws ? [{ href: `/workspaces/${ws.now.id}`, label: "홈", icon: "home" }, { href: "/servers", label: "서버", icon: "servers" }, { href: domainUrl("/domains"), label: "도메인", icon: "dns" }, points, help] : items;
    const sites = ([...(["servers", "domains"] as const), ...(id === "business" || corp ? (["business"] as const) : [])]).map((k) => ({ id: k, name: SITES[k].name, href: SITES[k].url(SITES[k].home) }));
    return (
      <div className={`relative flex min-h-screen flex-col ${dark ? "theme-dark" : ""}`}>
        {ann.map((a) => <div key={a.id} className={a.level === "danger" ? "bg-bad px-4 py-2 text-center text-sm text-white" : a.level === "warning" ? "bg-warn px-4 py-2 text-center text-sm text-white" : "bg-brand px-4 py-2 text-center text-sm text-white"}>{a.message}</div>)}
        {/* 휴대폰에서는 이 줄을 빼고 메뉴 줄만 둔다 (메뉴가 없는 워크스페이스 고르기 화면만 남긴다) */}
        <header className={`sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur ${root ? "" : "max-md:hidden"}`}>
          <div className="flex h-14 items-center gap-2 px-4 sm:gap-4 sm:px-5">
            <SiteSwitcher items={sites} here={id} tag={here.tag} home={here.home} top={appUrl("/workspaces")} space={space} {...(ws && !root ? { ws: ws.now, list: ws.list } : {})} />
            <div className="ml-auto flex items-center gap-3">
              <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="디스코드" className="hidden items-center gap-2 rounded-full px-2.5 py-1.5 text-sm font-semibold text-muted transition hover:text-[#8d97ff] sm:flex"><DiscordIcon className="h-5 w-5" /><span className="hidden lg:inline">디스코드</span></a>
              {/* 휴대폰: 사이드바 아래 계정 칸이 안 보여서 여기서 계정으로 */}
              <a href={where.split ? accountsUrl("/account") : "/account"} aria-label="내 계정" className="md:hidden"><Avatar name={user.name} src={user.avatar} size={28} /></a>
            </div>
          </div>
        </header>
        {!user.emailVerifiedAt && <div className="border-b border-line bg-panel2 px-4 py-2 text-center text-sm text-warn">이메일 인증이 필요해요. <a href={where.split ? accountsUrl("/account") : "/account"} className="underline">다시 보내기</a></div>}
        <div className="flex flex-1 flex-col md:flex-row">
          {!root && <aside className="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-bg/90 px-3 py-2 backdrop-blur md:top-14 md:block md:h-[calc(100vh-3.5rem)] md:w-56 md:shrink-0 md:overflow-y-auto md:border-b-0 md:border-r md:bg-transparent md:px-3 md:py-5 lg:w-64 lg:px-4">
            <SideNav items={nav ?? menu} discord={id === "servers" ? DISCORD_URL : undefined} spaces={inside ? appUrl("/workspaces") : undefined} />
            <a href={where.split ? accountsUrl("/account") : "/account"} aria-label="내 계정" className="shrink-0 md:hidden"><Avatar name={user.name} src={user.avatar} size={30} /></a>
            <SideAccount name={user.name} avatar={user.avatar} accountHref={where.split ? accountsUrl("/account") : "/account"} logoutHref={id === "servers" ? where.home : here.landing()} />
          </aside>}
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
          <a href={where.pub || user ? "/" : where.home} className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-semibold tracking-tight"><Logo size={26} />{own ? here.name : "Audest"}</a>
          {where.pub ? (
            // audest.kr: 소개 메뉴만. 관리는 dash 로
            <>
              <nav className="hidden min-w-0 flex-1 items-center gap-6 whitespace-nowrap text-sm text-muted md:flex">
                {pubNav.map((i, n) => <Link key={i.href} href={i.href} className={`hover:text-white ${n >= 5 ? "hidden xl:inline" : ""}`}>{i.label}</Link>)}
              </nav>
              <div className="ml-auto flex items-center gap-2 text-sm">
                <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="디스코드" className="hidden items-center gap-2 rounded-full px-3 py-2 font-semibold text-muted transition hover:text-[#8d97ff] sm:flex"><DiscordIcon className="h-5 w-5" /><span className="hidden lg:inline">디스코드</span></a>
                {id === "business" ? <a href="#contact" className="whitespace-nowrap rounded-full bg-white px-4 py-2 font-semibold text-[#05060a] hover:bg-white/90 sm:px-5">도입 문의</a> : user ? (
                  <a href={id === "docs" ? SITES[from].url(SITES[from].home) : own ? here.url(here.home) : `${where.app}/dashboard`} className="whitespace-nowrap rounded-full bg-white px-4 py-2 font-semibold text-[#05060a] hover:bg-white/90 sm:px-5">{id === "docs" ? `${SITES[from].tag} 화면으로` : id === "domains" ? "내 도메인" : "대시보드"}</a>
                ) : (<>
                  <a href={login("login")} className="whitespace-nowrap rounded-full px-3 py-2 font-semibold text-muted hover:text-white sm:px-4">{L("nav.login")}</a>
                  <a href={login("register")} className="whitespace-nowrap rounded-full bg-white px-4 py-2 font-semibold text-[#05060a] hover:bg-white/90 sm:px-5">가입하기</a>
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
      {user && !user.emailVerifiedAt && <div className="border-b border-line bg-panel2 px-4 py-2 text-center text-sm text-warn">이메일 인증이 필요해요. <a href={where.split ? accountsUrl("/account") : "/account"} className="underline">다시 보내기</a></div>}
      {hero && <div className="relative"><PageHero {...hero} /></div>}
      <main className={`page-in relative ${bare ? "flex-1" : `mx-auto w-full max-w-6xl flex-1 px-5 ${hero ? "py-12" : "py-10"}`}`}>{children}</main>
      <footer className="relative border-t border-line py-8 text-sm text-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5">
          <span>© {new Date().getFullYear()} 버내호스팅</span>
          <div className="flex flex-wrap gap-5">
            {own || id === "account" ? <a href={where.home}>Audest 홈</a> : <><Link href="/support">고객지원</Link><a href="/shield">Audefend</a><a href="/showcase">서버 둘러보기</a><a href="/tools">무료 도구</a><a href="/ai">Audest AI</a><a href="/notice">공지사항</a><a href="/blog">블로그</a><a href={statusUrl("/")}>서비스 상태</a><a href="/reviews">이용 후기</a><a href="/about">Audest 소개</a><a href="/brand">브랜드 키트</a><a href={businessUrl("/")}>Audest Business</a><a href="/about/storage">S3 Storage</a><a href={domainUrl("/")}>Audest Domains</a><a href="/about/cloudflare">Cloudflare vs Audest</a><a href="/advisor">AI 서버 상담</a><a href={docsUrl("/faq")}>자주 묻는 질문</a><a href={docsUrl("/")}>사용 가이드</a></>}{LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`} className={d.slug === "privacy" ? "font-semibold text-white/80" : ""}>{d.title}</Link>)}
          </div>
        </div>
        <p className="mx-auto mt-4 max-w-6xl px-5 text-xs leading-relaxed text-muted/80">{COMPANY_LINE}</p>
      </footer>
    </div>
  );
}
