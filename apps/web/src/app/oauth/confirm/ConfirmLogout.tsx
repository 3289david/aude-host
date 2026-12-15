"use client";
import { api } from "@/lib/api";
import { Button } from "@/components/ui";

export function ConfirmLogout({ to }: { to: string }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-2">
      <Button variant="ghost" onClick={() => { window.location.href = "/account"; }}>계속 로그인해 두기</Button>
      <Button onClick={() => void api("/api/auth/logout", { method: "POST" }).finally(() => { window.location.href = to; })}>로그아웃하기</Button>
    </div>
  );
}
