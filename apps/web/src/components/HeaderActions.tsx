"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Avatar } from "./Avatar";
import { toast } from "./ui";

export function HeaderActions({ user, locale, labels, accountHref, logoutHref, loginNext }: { accountHref: string; /** 로그아웃하면 갈 곳 (쓰던 서비스의 첫 화면) */ logoutHref: string; loginNext: string; user: { name: string; points: number; verified: boolean; avatar?: string | null } | null; locale: string; labels: { login: string; register: string; logout: string; account: string } }) {
  const router = useRouter();
  const switchLocale = async () => {
    const next = locale === "ko" ? "en" : "ko";
    document.cookie = `aude_locale=${next}; path=/; max-age=31536000; samesite=lax`;
    if (user) await api("/api/me", { method: "PATCH", body: { locale: next } }).catch(() => undefined);
    router.refresh();
  };
  return (
    <div className="ml-auto flex items-center gap-3 text-sm">
      <button type="button" onClick={switchLocale} aria-label={locale === "ko" ? "Switch to English" : "한국어로 바꾸기"} className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:text-white">{locale === "ko" ? "EN" : "한국어"}</button>
      {user ? (
        <>
          <Link href="/points" className="hidden text-xs text-muted sm:inline">{user.points.toLocaleString()} P</Link>
          <a href={accountHref} title={labels.account} className="flex items-center gap-2 hover:text-brand2"><Avatar name={user.name} src={user.avatar} size={28} /><span className="hidden sm:inline">{user.name}</span></a>
          <button className="whitespace-nowrap text-muted hover:text-white" onClick={async () => { try { await api("/api/auth/logout", { method: "POST" }); window.location.href = logoutHref; } catch (e) { toast.err(e); } }}>{labels.logout}</button>
        </>
      ) : (
        <>
          <a href={`/login?next=${encodeURIComponent(loginNext)}`} className="text-muted hover:text-white">{labels.login}</a>
          <a href={`/register?next=${encodeURIComponent(loginNext)}`} className="rounded-lg bg-brand px-3 py-1.5 font-medium text-white hover:bg-brand2">{labels.register}</a>
        </>
      )}
    </div>
  );
}
