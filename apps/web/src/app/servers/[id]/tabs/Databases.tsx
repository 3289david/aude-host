"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Card, Loading, useApi, useAction, ask, Button, Modal } from "@/components/ui";
import { ActIcon } from "@/components/FileIcon";
import { DbOne } from "./DbStudio";
import type { TabProps } from "../types";

export type Db = { id: string; name: string; username: string; host: string; port: number; from: string; password: string | null };

/** 설정 › 데이터베이스: 서버 안에서 쓸 MySQL 을 만들고 접속 정보를 본다 (개수 무제한) */
export function Databases({ s, reload }: TabProps) {
  const d = useApi<{ databases: Db[]; supported: boolean }>(`/api/servers/${s.id}/databases`);
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [win, setWin] = useState(false), [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  if (!d.data.supported) return <Card title="데이터베이스"><p className="text-sm text-muted">VPS에서는 직접 설치해 주세요.</p></Card>;
  if ((d.data as { preparing?: boolean }).preparing) return <Card title="데이터베이스"><p className="text-sm text-muted">서버를 준비하는 중이에요.</p></Card>;
  const post = (body: Record<string, unknown>) => api(`/api/servers/${s.id}/databases`, { body });
  if (open) return <DbOne s={s} reload={reload} source={open.id} name={open.name} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4"><h2 className="text-lg font-bold">데이터베이스 {d.data.databases.length}개</h2><Button onClick={() => setWin(true)}>만들기</Button></div>
      <Modal open={win} onClose={() => setWin(false)} title="데이터베이스 만들기">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run("c", async () => { await post({ action: "create", name: name.trim() }); setName(""); setWin(false); await d.reload(); }, "만들었어요."); }}>
          <input value={name} onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))} maxLength={32} placeholder="이름 (영문 · 숫자 · _)"
            className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none focus:border-accent" />
          <button disabled={!name.trim() || busy === "c"} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "c" ? "만드는 중…" : "만들기"}</button>
        </form>
      </Modal>

      {d.data.databases.length === 0 ? <section className="rounded-3xl border border-line bg-white/[0.02] p-8 text-center"><p className="text-sm text-muted">아직 만든 데이터베이스가 없어요.</p></section> : (
        <DbList s={s} list={d.data.databases} open={setOpen} onChange={d.reload} />
      )}
    </div>
  );
}

function DbList({ s, list, open, onChange }: { s: TabProps["s"]; list: Db[]; open: (x: { id: string; name: string }) => void; onChange: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
      {list.map((x) => (
        <div key={x.id} className="flex items-center gap-3 border-b border-line/60 px-4 py-3 last:border-0 sm:px-5">
          <button onClick={() => open({ id: x.id, name: x.name })} className="flex min-w-0 flex-1 items-center gap-4 py-1 text-left">
            <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0zM4 6c0 2 16 2 16 0M4 12c0 2 16 2 16 0" /></svg>
            <span className="min-w-0"><span className="block truncate font-mono font-bold">{x.name}</span><span className="block truncate text-xs text-muted">MySQL · {x.host}:{x.port}</span></span>
          </button>
          <button onClick={() => open({ id: x.id, name: x.name })} className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold transition hover:border-white/50">열기</button>
          <button disabled={busy === `d${x.id}`} aria-label={`${x.name} 지우기`} onClick={async () => { if (await ask.confirm(`${x.name} 을(를) 지울까요? 안의 데이터가 모두 사라지고 되돌릴 수 없어요.`)) void run(`d${x.id}`, async () => { await api(`/api/servers/${s.id}/databases`, { body: { action: "delete", dbId: x.id } }); await onChange(); }, "지웠어요."); }}
            className="grid h-10 w-10 place-items-center rounded-full text-muted transition hover:bg-bad/10 hover:text-bad"><ActIcon name="trash" size={16} /></button>
        </div>
      ))}
    </div>
  );
}

/** 봇 · 마인크래프트: 예전에 서버 안에 만들어 둔 것. 새로 만들 수는 없고 데이터를 보고 옮기거나 지울 수 있다 */
export function OldDatabases({ s, reload, list, onChange }: TabProps & { list: Db[]; onChange: () => Promise<unknown> }) {
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  if (open) return <DbOne s={s} reload={reload} source={open.id} name={open.name} onBack={() => setOpen(null)} />;
  return <DbList s={s} list={list} open={setOpen} onChange={onChange} />;
}
