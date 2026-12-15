"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Input, Copy, useApi, useAction, Badge } from "@/components/ui";

/** 감사 기록 내려받기 · 회사 시스템으로 보내기 (기업) */
export function Hooks({ workspaceId }: { workspaceId: string }) {
  const url = `/api/workspaces/${workspaceId}/hooks`;
  const d = useApi<{ id: string; url: string; lastStatus: number | null; lastAt: string | null }[]>(url);
  const { busy, run } = useAction();
  const [v, setV] = useState(""), [secret, setSecret] = useState("");
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-bold">감사 기록 내보내기</h2><p className="mt-1 text-sm text-muted">기록을 엑셀 파일로 받거나, 기록이 생길 때마다 회사 시스템으로 보낼 수 있어요.</p></div>
        <a href={`/api/workspaces/${workspaceId}/audit/csv`} className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-white/5">CSV 내려받기</a>
      </div>
      <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); void run("add", async () => { const r = await api<{ secret: string }>(url, { body: { url: v } }); setSecret(r.secret); setV(""); await d.reload(); }, "웹훅을 넣었어요."); }}>
        <Input value={v} onChange={(e) => setV(e.target.value)} placeholder="https://logs.company.co.kr/audest" /><Button loading={busy === "add"} disabled={!v.startsWith("https://")}>웹훅 넣기</Button>
      </form>
      {secret && <div className="mt-3 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm">서명 키예요. 지금 한 번만 보여 드려요. <code>X-Audest-Signature</code> 헤더(HMAC-SHA256)를 이 키로 확인해 주세요.<div className="mt-2 flex items-center gap-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{secret}</span><Copy text={secret} /></div></div>}
      <ul className="mt-3 divide-y divide-line text-sm">{(d.data ?? []).map((h) => (
        <li key={h.id} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1 truncate font-mono text-xs">{h.url}</span>{h.lastAt && <><Badge tone={h.lastStatus && h.lastStatus < 300 ? "ok" : "bad"}>{h.lastStatus || "연결 실패"}</Badge><span className="text-xs text-muted">{dt(h.lastAt)}</span></>}
          <button className="text-xs text-muted hover:text-bad" onClick={() => void run(h.id, async () => { await api(url, { method: "DELETE", body: { hookId: h.id } }); await d.reload(); }, "지웠어요.")}>지우기</button></li>))}</ul>
    </section>
  );
}
