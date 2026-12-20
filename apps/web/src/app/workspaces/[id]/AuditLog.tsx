"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Input, Loading, Select, useApi } from "@/components/ui";
import { ACTION } from "./labels";

type Log = { id: string; action: string; target: string | null; meta: Record<string, unknown> | null; ip: string | null; createdAt: string; actor: string | null; actorEmail: string | null };
type R = { rows: Log[]; more: boolean; keepDays: number };

const KINDS: [string, string][] = [["", "모든 일"], ["member", "멤버"], ["login", "로그인"], ["security", "보안 설정"], ["server", "서버"], ["domain", "도메인"], ["app", "서비스 로그인"]];
const RANGES: [string, string][] = [["1", "오늘"], ["7", "7일"], ["30", "30일"], ["90", "90일"], ["365", "1년"]];

/** 감사 기록: 기간 · 종류 · 사람 · 검색어로 찾고, 기업은 파일로 받는다 */
export function AuditLog({ workspaceId, biz, members }: { workspaceId: string; biz: boolean; members: { id: string; name: string }[] }) {
  const [f, setF] = useState({ days: "30", kind: "", actor: "", q: "" }), [q, setQ] = useState("");
  const [extra, setExtra] = useState<Log[]>([]), [more, setMore] = useState<boolean | null>(null), [loadingMore, setLoadingMore] = useState(false);
  const params = new URLSearchParams({ from: new Date(Date.now() - Number(f.days) * 86400_000).toISOString(), ...(f.kind ? { kind: f.kind } : {}), ...(f.actor ? { actor: f.actor } : {}), ...(f.q ? { q: f.q } : {}) });
  const base = `/api/workspaces/${workspaceId}/audit`;
  const d = useApi<R>(`${base}?${params}`);
  const set = (p: Partial<typeof f>) => { setExtra([]); setMore(null); setF({ ...f, ...p }); };
  const rows = [...(d.data?.rows ?? []), ...extra], hasMore = more ?? d.data?.more ?? false;
  const loadMore = async () => {
    const last = rows[rows.length - 1]; if (!last) return;
    setLoadingMore(true);
    try { const r = await api<R>(`${base}?${params}&before=${encodeURIComponent(last.createdAt)}`); setExtra([...extra, ...r.rows]); setMore(r.more); } finally { setLoadingMore(false); }
  };
  const ranges = RANGES.filter(([v]) => Number(v) <= (d.data?.keepDays ?? (biz ? 365 : 30)));
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">감사 기록</h2>
        {biz && <div className="flex gap-2">
          <a href={`${base}/export?format=csv&${params}`} className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-white/5">CSV</a>
          <a href={`${base}/export?format=jsonl&${params}`} className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-white/5">JSON Lines</a>
        </div>}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <Select aria-label="기간" value={f.days} onChange={(e) => set({ days: e.target.value })}>{ranges.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select aria-label="종류" value={f.kind} onChange={(e) => set({ kind: e.target.value })}>{KINDS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</Select>
        <Select aria-label="사람" value={f.actor} onChange={(e) => set({ actor: e.target.value })}><option value="">모든 사람</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
        <form onSubmit={(e) => { e.preventDefault(); set({ q }); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="검색 (IP, 대상, 이메일)" /></form>
      </div>
      {!d.data ? <div className="mt-4"><Loading error={d.error} /></div> : rows.length === 0 ? <p className="mt-5 text-sm text-muted">찾는 기록이 없어요.</p> : (
        <ul className="mt-4 divide-y divide-line text-sm">
          {rows.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="w-36 shrink-0 text-xs text-muted">{dt(l.createdAt)}</span>
              <span className="font-semibold" title={l.actorEmail ?? undefined}>{l.actor ?? "시스템"}</span>
              <span>{ACTION[l.action] ?? l.action}</span>
              {l.target && <span className="truncate text-xs text-muted">{String(l.meta?.name ?? l.meta?.email ?? l.target)}</span>}
              {l.ip && <span className="ml-auto font-mono text-xs text-muted">{l.ip}</span>}
            </li>
          ))}
        </ul>
      )}
      {hasMore && <Button className="mt-3" variant="ghost" loading={loadingMore} onClick={() => void loadMore()}>더 보기</Button>}
    </section>
  );
}
