"use client";
import { api } from "@/lib/api";
import { Avatar } from "./Avatar";
import { toast } from "./ui";

/** 사이드바 맨 아래: 내 계정 · 로그아웃 (위쪽 줄은 비워 둔다) */
export function SideAccount({ name, avatar, accountHref, logoutHref }: { name: string; avatar?: string | null; accountHref: string; logoutHref: string }) {
  const logout = async () => { try { await api("/api/auth/logout", { method: "POST" }); window.location.href = logoutHref; } catch (e) { toast.err(e); } };
  return (
    <div className="mt-4 hidden items-center gap-2 border-t border-line pt-4 md:flex">
      <a href={accountHref} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-white/[0.05]"><Avatar name={name} src={avatar} size={26} /><span className="truncate">{name}</span></a>
      <button type="button" onClick={() => void logout()} className="shrink-0 rounded-lg px-2 py-1.5 text-xs text-muted hover:text-white">로그아웃</button>
    </div>
  );
}
