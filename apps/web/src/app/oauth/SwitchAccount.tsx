"use client";
import { api } from "@/lib/api";

/** 다른 계정으로 로그인하기 */
export function SwitchAccount({ next }: { next: string }) {
  return (
    <button type="button" className="mt-4 text-sm text-muted underline hover:text-white"
      onClick={() => void api("/api/auth/logout", { method: "POST" }).finally(() => { window.location.href = `/login?next=${encodeURIComponent(next)}`; })}>다른 계정으로 로그인하기</button>
  );
}
