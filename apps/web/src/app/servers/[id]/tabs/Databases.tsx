"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAction, ask } from "@/components/ui";
import { ActIcon } from "@/components/FileIcon";
import { DbOne } from "./DbStudio";
import type { TabProps } from "../types";

export type Db = { id: string; name: string; username: string; host: string; port: number; from: string; password: string | null };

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

/** 예전에 서버 안에 만들어 둔 것. 새로 만들 수는 없고 데이터를 보고 옮기거나 지울 수 있다 */
export function OldDatabases({ s, reload, list, onChange }: TabProps & { list: Db[]; onChange: () => Promise<unknown> }) {
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  if (open) return <DbOne s={s} reload={reload} source={open.id} name={open.name} onBack={() => setOpen(null)} />;
  return <DbList s={s} list={list} open={setOpen} onChange={onChange} />;
}
