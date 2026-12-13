"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Input, Loading, useApi, toast } from "@/components/ui";

type Ws = { id: string; name: string; slug: string; plan: string; role: string };
const ROLE: Record<string, string> = { OWNER: "소유자", ADMIN: "관리자", MEMBER: "멤버", BILLING: "결제 담당", VIEWER: "보기만" };

export function WorkspaceList() {
  const list = useApi<Ws[]>("/api/workspaces");
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  if (!list.data) return <Loading error={list.error} />;
  const create = async () => {
    setBusy(true);
    try { const w = await api<{ id: string }>("/api/workspaces", { body: { name } }); toast.ok("워크스페이스를 만들었어요."); navTo(router, `/workspaces/${w.id}`); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="stagger grid gap-3 sm:grid-cols-3">
        {[["팀원 초대", "역할을 정해서 함께 서버와 도메인을 관리해요."], ["보안 정책", "IP 제한, 2단계 인증 필수, 회사 SSO 를 걸 수 있어요."], ["감사 기록", "누가 언제 무엇을 했는지 모두 남아요."]].map(([t, d]) => (
          <div key={t} className="rounded-2xl border border-line bg-white/[0.03] p-4"><div className="font-bold">{t}</div><div className="mt-1 text-sm text-muted">{d}</div></div>
        ))}
      </div>
      <div className="stagger space-y-3">
        {list.data.map((w) => (
          <Link key={w.id} href={`/workspaces/${w.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-white/[0.03] p-4 transition hover:-translate-y-0.5 hover:border-accent/50">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent/20 text-lg font-black text-[#c4b5fd]">{w.name.slice(0, 1)}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-bold">{w.name}</span><span className="text-xs text-muted">{ROLE[w.role] ?? w.role} · {w.plan === "ENTERPRISE" ? "기업" : "팀"}</span></span>
            <span className="text-muted">→</span>
          </Link>
        ))}
        {list.data.length === 0 && <p className="text-sm text-muted">아직 워크스페이스가 없어요. 아래에서 하나 만들어 보세요.</p>}
      </div>
      <div className="rounded-3xl border border-line bg-white/[0.02] p-5">
        <div className="font-bold">새 워크스페이스</div>
        <div className="mt-3 flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="팀 · 회사 이름" maxLength={40} />
          <Button loading={busy} disabled={name.trim().length < 2} onClick={() => void create()}>만들기</Button>
        </div>
      </div>
    </div>
  );
}
