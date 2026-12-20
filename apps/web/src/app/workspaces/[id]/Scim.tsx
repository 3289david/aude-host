"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Loading, useApi, useAction, Badge, Copy, ask } from "@/components/ui";

type S = { baseUrl: string; on: boolean; createdAt: string | null; lastUsedAt: string | null; users: number; deactivated: number };

/** SCIM 2.0: 회사 계정 시스템이 멤버를 자동으로 넣고 빼게 */
export function Scim({ workspaceId }: { workspaceId: string }) {
  const d = useApi<S>(`/api/workspaces/${workspaceId}/scim`);
  const { busy, run } = useAction();
  const [token, setToken] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  const s = d.data;
  const rotate = () => run("tok", async () => { const r = await api<{ token: string }>(`/api/workspaces/${workspaceId}/scim`, { method: "POST" }); setToken(r.token); await d.reload(); }, "SCIM 토큰을 만들었어요.");
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">자동 계정 관리 (SCIM)</h2>
        <Badge tone={s.on ? "ok" : "muted"}>{s.on ? "켜짐" : "꺼짐"}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">Okta · Microsoft Entra ID 에서 직원을 넣고 빼면 여기에도 바로 반영돼요. 사용 중지된 직원은 멤버에서 빠지고 모든 기기에서 로그아웃돼요.</p>
      <div className="mt-4 space-y-2">
        <div className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="w-28 shrink-0 font-sans text-muted">SCIM 주소</span><span className="min-w-0 flex-1 truncate">{s.baseUrl}</span><Copy text={s.baseUrl} /></div>
        {token && <div className="pop-in rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm"><b>Bearer 토큰</b>이에요. 지금 한 번만 보여요.<div className="mt-2 flex items-center gap-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{token}</span><Copy text={token} /></div></div>}
      </div>
      {s.on && <p className="mt-3 text-xs text-muted">SCIM 으로 관리하는 직원 {s.users}명 · 사용 중지 {s.deactivated}명 · 마지막 요청 {s.lastUsedAt ? dt(s.lastUsedAt) : "아직 없음"}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button loading={busy === "tok"} onClick={() => void (async () => { if (s.on && !(await ask.confirm("새 토큰을 만들면 지금 토큰은 바로 못 써요. 회사 계정 시스템의 토큰도 바꿔 주세요."))) return; await rotate(); })()}>{s.on ? "토큰 새로 만들기" : "SCIM 켜기"}</Button>
        {s.on && <Button variant="ghost" loading={busy === "off"} onClick={() => void (async () => { if (!(await ask.confirm("SCIM 을 끌까요? 멤버는 그대로 남아요."))) return; await run("off", async () => { await api(`/api/workspaces/${workspaceId}/scim`, { method: "DELETE" }); setToken(""); await d.reload(); }, "SCIM 을 껐어요."); })()}>끄기</Button>}
      </div>
    </section>
  );
}
