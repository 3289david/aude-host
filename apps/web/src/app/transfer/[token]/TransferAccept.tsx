"use client";
import Link from "next/link";
import { navTo } from "@/components/TopLoader";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Button, toast, ask } from "@/components/ui";

export function TransferAccept({ token, server, email, loggedIn, wrongAccount }: { token: string; server: string; email: string; loggedIn: boolean; wrongAccount: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const next = encodeURIComponent(`/transfer/${token}`);
  return (
    <div className="mx-auto max-w-md rounded-3xl border border-line bg-white/[0.03] p-7 text-center">
      <div className="text-sm text-muted">넘겨받을 서버</div>
      <div className="mt-1 text-2xl font-extrabold">{server}</div>
      <p className="mt-3 text-sm text-muted">받으면 이 서버의 결제와 연장을 내가 맡아요.</p>
      {!loggedIn ? (
        <div className="mt-7 flex flex-col gap-2">
          <Link href={`/login?next=${next}`} className="rounded-full bg-white py-3 font-bold text-[#05060a]">로그인하고 받기</Link>
          <Link href={`/register?next=${next}`} className="text-sm text-muted hover:text-white">계정이 없어요</Link>
        </div>
      ) : wrongAccount ? (
        <p className="mt-7 text-sm text-warn">지금 계정과 받을 이메일이 달라요. {email} 계정으로 로그인해 주세요.</p>
      ) : (
        <Button className="mt-7 w-full" loading={busy} onClick={async () => { if (!(await ask.confirm(`${server} 의 주인이 돼요. 받을까요?`))) return; setBusy(true); try { const r = await api<{ serverId: string }>("/api/transfers/accept", { body: { token } }); navTo(router, `/servers/${r.serverId}`); } catch (e) { toast.err(e); } finally { setBusy(false); } }}>소유권 받기</Button>
      )}
    </div>
  );
}
