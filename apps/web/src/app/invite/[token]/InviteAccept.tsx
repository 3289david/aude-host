"use client";
import { navTo } from "@/components/TopLoader";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Button, toast } from "@/components/ui";

export function InviteAccept({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-md text-center">
      <p className="mt-3 text-muted">초대받은 이메일 계정으로 로그인한 상태에서 수락하세요.</p>
      <Button className="mt-8" loading={busy} onClick={async () => { setBusy(true); try { const r = await api<{ serverId: string }>("/api/invites/accept", { body: { token } }); navTo(router, `/servers/${r.serverId}`); } catch (e) { toast.err(e); if ((e as { status?: number }).status === 401) navTo(router, `/login?next=/invite/${token}`); } finally { setBusy(false); } }}>초대 수락</Button>
    </div>
  );
}
