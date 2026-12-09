"use client";
import Link from "next/link";
import { navTo } from "@/components/TopLoader";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Button, toast } from "@/components/ui";

export function InviteAccept({ token, server, role, email, loggedIn, wrongAccount }: { token: string; server: string; role: string; email: string; loggedIn: boolean; wrongAccount: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <div className="mx-auto max-w-md rounded-3xl border border-line bg-white/[0.03] p-7 text-center">
      <div className="text-sm text-muted">초대받은 서버</div>
      <div className="mt-1 text-2xl font-extrabold">{server}</div>
      <div className="mt-2 text-sm text-muted">역할 <b className="text-white">{role}</b> · {email}</div>
      {!loggedIn ? (
        <div className="mt-7 flex flex-col gap-2">
          <Link href={`/login?next=${next}`} className="rounded-full bg-white py-3 font-bold text-[#05060a]">로그인하고 수락하기</Link>
          <Link href={`/register?next=${next}`} className="text-sm text-muted hover:text-white">계정이 없어요</Link>
        </div>
      ) : wrongAccount ? (
        <p className="mt-7 text-sm text-warn">지금 계정과 초대받은 이메일이 달라요. {email} 계정으로 로그인해 주세요.</p>
      ) : (
        <Button className="mt-7 w-full" loading={busy} onClick={async () => { setBusy(true); try { const r = await api<{ serverId: string }>("/api/invites/accept", { body: { token } }); navTo(router, `/servers/${r.serverId}`); } catch (e) { toast.err(e); } finally { setBusy(false); } }}>초대 수락</Button>
      )}
    </div>
  );
}
