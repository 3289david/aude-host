import Link from "next/link";
import { db, t, eq, and, lte, or, isNull, gt } from "@aude/db";
import { getUser } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { tr } from "@/lib/i18n";
import { HeaderActions } from "./HeaderActions";
import { Logo } from "./Logo";
import { Stars } from "./Stars";
import { COMPANY_LINE } from "@/lib/company";
import { PageHero, type Hero } from "./PageHero";

async function announcements() {
  try {
    const now = new Date();
    return await db.select().from(t.announcements).where(and(eq(t.announcements.active, true), lte(t.announcements.startsAt, now), or(isNull(t.announcements.endsAt), gt(t.announcements.endsAt, now))));
  } catch { return []; }
}

export async function Shell({ children, wide, bare, dark = true, stars = false, hero }: { children: React.ReactNode; wide?: boolean; bare?: boolean; dark?: boolean; stars?: boolean; hero?: Hero }) {
  const [user, locale, ann] = await Promise.all([getUser().catch(() => null), getLocale(), announcements()]);
  const L = (k: Parameters<typeof tr>[1]) => tr(locale, k);
  return (
    <div className={`relative flex min-h-screen flex-col ${dark ? "theme-dark" : ""}`}>
      {dark && stars && <Stars />}
      {ann.map((a) => <div key={a.id} className={a.level === "danger" ? "bg-bad px-4 py-2 text-center text-sm text-white" : a.level === "warning" ? "bg-warn px-4 py-2 text-center text-sm text-white" : "bg-brand px-4 py-2 text-center text-sm text-white"}>{a.message}</div>)}
      <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5">
          <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><Logo size={26} />Aude Host</Link>
          <nav className="hidden flex-1 items-center gap-6 text-sm text-muted md:flex">
            {user && <Link href="/dashboard" className="hover:text-white">{L("nav.dashboard")}</Link>}
            <Link href="/order" className="hover:text-white">{L("nav.order")}</Link>
            {user && <Link href="/servers" className="hover:text-white">내 서버</Link>}
            {user && <Link href="/points" className="hover:text-white">{L("nav.points")}</Link>}
            {user && <Link href="/sites" className="hover:text-white">{L("nav.sites")}</Link>}
            {user && <Link href="/shield" className="hover:text-white">Shield</Link>}
            <Link href="/blog" className="hover:text-white">{L("nav.blog")}</Link>
            {!stars && <Link href="/support" className="hover:text-white">{L("nav.support")}</Link>}
            {user?.role === "ADMIN" && <Link href="/admin" className="text-warn hover:text-white">{L("nav.admin")}</Link>}
          </nav>
          <HeaderActions user={user ? { name: user.name, points: user.points, verified: !!user.emailVerifiedAt, avatar: user.avatar } : null} locale={locale} labels={{ login: L("nav.login"), register: L("nav.register"), logout: L("nav.logout"), account: L("nav.account") }} />
        </div>
      </header>
      {user && !user.emailVerifiedAt && <div className="border-b border-line bg-panel2 px-4 py-2 text-center text-sm text-warn">이메일 인증이 필요합니다. <Link href="/account" className="underline">다시 보내기</Link></div>}
      {hero && <div className="relative"><PageHero {...hero} /></div>}
      <main className={`relative ${bare ? "flex-1" : `mx-auto w-full max-w-6xl flex-1 px-5 ${hero ? "py-12" : "py-10"}`}`}>{children}</main>
      <footer className="relative border-t border-line py-8 text-sm text-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5">
          <span>© {new Date().getFullYear()} Aude Host</span>
          <div className="flex flex-wrap gap-5">
            <Link href="/support">고객지원</Link><Link href="/legal/terms">{L("footer.terms")}</Link><Link href="/legal/refund">{L("footer.refund")}</Link><Link href="/legal/fair-use">{L("footer.fair")}</Link><Link href="/legal/privacy">{L("footer.privacy")}</Link>
          </div>
        </div>
        <p className="mx-auto mt-4 max-w-6xl px-5 text-xs leading-relaxed text-muted/80">{COMPANY_LINE}</p>
      </footer>
    </div>
  );
}
