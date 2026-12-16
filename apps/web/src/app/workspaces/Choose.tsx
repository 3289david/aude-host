"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Field, Input, Modal, toast } from "@/components/ui";

type W = { id: string; name: string; personal: boolean; servers: number; domains: number; members: number };
/** 맨 처음 화면: 워크스페이스를 고른다. 서버와 도메인은 그 안에 있다 */
export function Choose({ list, next }: { list: W[]; next: string | null }) {
  const [busy, setBusy] = useState(""), [win, setWin] = useState(false), [name, setName] = useState("");
  const enter = async (id: string) => { setBusy(id); try { await api("/api/workspaces/current", { body: { id } }); window.location.href = next ?? `/workspaces/${id}`; } catch (e) { toast.err(e); setBusy(""); } };
  const make = async () => { setBusy("new"); try { const w = await api<{ id: string }>("/api/workspaces", { body: { name: name.trim() } }); await enter(w.id); } catch (e) { toast.err(e); setBusy(""); } };
  return (
    <div className="mx-auto max-w-3xl py-6 md:py-12">
      <div className="mb-6 flex items-center justify-between gap-4"><h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">워크스페이스</h1><Button onClick={() => setWin(true)}>만들기</Button></div>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
        {list.map((w) => (
          <li key={w.id}><button type="button" disabled={!!busy} onClick={() => void enter(w.id)} className="group flex w-full items-center gap-4 px-6 py-5 text-left transition hover:bg-white/[0.04] disabled:opacity-60">
            <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-lg font-black ${w.personal ? "bg-white/15" : "bg-accent/30 text-[#d9ceff]"}`}>{w.name.slice(0, 1)}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-lg font-bold">{w.name}</span><span className="text-sm text-muted">서버 {w.servers} · 도메인 {w.domains}{!w.personal && ` · 멤버 ${w.members}`}</span></span>
            <span aria-hidden="true" className="text-muted transition group-hover:translate-x-1 group-hover:text-white">→</span>
          </button></li>))}
      </ul>
      <Modal open={win} onClose={() => setWin(false)} title="워크스페이스 만들기"><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void make(); }}><Field label="이름"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="우리 팀" maxLength={40} /></Field><Button type="submit" className="w-full" loading={busy === "new"} disabled={name.trim().length < 2 || !!busy}>만들기</Button></form></Modal>
    </div>
  );
}
