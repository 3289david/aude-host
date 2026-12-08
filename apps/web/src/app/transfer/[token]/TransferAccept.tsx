"use client";
import { navTo } from "@/components/TopLoader";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Button, toast } from "@/components/ui";

export function TransferAccept({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-md text-center">
      <p className="mt-3 text-muted">수락하면 서버의 결제와 갱신 책임이 이 계정으로 넘어옵니다.</p>
      <Button className="mt-8" loading={busy} onClick={async () => { setBusy(true); try { const r = await api<{ serverId: string }>("/api/transfers/accept", { body: { token } }); navTo(router, `/servers/${r.serverId}`); } catch (e) { toast.err(e); if ((e as { status?: number }).status === 401) navTo(router, `/login?next=/transfer/${token}`); } finally { setBusy(false); } }}>소유권 받기</Button>
    </div>
  );
}
