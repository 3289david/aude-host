"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, toast } from "@/components/ui";

export function JoinWorkspace({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="pop-in mx-auto max-w-md rounded-3xl border border-line bg-white/[0.03] p-7 text-center">
      <div className="text-2xl font-extrabold">워크스페이스 초대</div>
      <p className="mt-2 text-sm text-muted">수락하면 이 워크스페이스의 서버와 도메인을 역할대로 함께 관리할 수 있어요.</p>
      <Button className="mt-6 w-full" loading={busy} disabled={!token} onClick={async () => {
        setBusy(true);
        try { const r = await api<{ workspaceId: string }>("/api/workspaces/join", { body: { token } }); toast.ok("워크스페이스에 들어왔어요."); navTo(router, `/workspaces/${r.workspaceId}`); }
        catch (e) { toast.err(e); } finally { setBusy(false); }
      }}>초대 수락하기</Button>
    </div>
  );
}
