"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Card, Copy, Loading, useApi, useAction, ask, Button, Modal } from "@/components/ui";
import type { TabProps } from "../types";

type Db = { id: string; name: string; username: string; host: string; port: number; from: string; password: string | null };

/** 설정 › 데이터베이스: 서버 안에서 쓸 MySQL 을 만들고 접속 정보를 본다 (개수 무제한) */
export function Databases({ s }: TabProps) {
  const d = useApi<{ databases: Db[]; supported: boolean }>(`/api/servers/${s.id}/databases`);
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [show, setShow] = useState<Record<string, boolean>>({}), [win, setWin] = useState(false);
  if (!d.data) return <Loading error={d.error} />;
  if (!d.data.supported) return <Card title="데이터베이스"><p className="text-sm text-muted">VPS에서는 직접 설치해 주세요.</p></Card>;
  if ((d.data as { preparing?: boolean }).preparing) return <Card title="데이터베이스"><p className="text-sm text-muted">서버를 준비하는 중이에요. 준비가 끝나면 여기서 바로 만들 수 있어요.</p></Card>;
  const post = (body: Record<string, unknown>) => api(`/api/servers/${s.id}/databases`, { body });
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4"><h2 className="text-xl font-bold">데이터베이스 <span className="font-normal text-muted">{d.data.databases.length}</span></h2><Button onClick={() => setWin(true)}>만들기</Button></div>
      <Modal open={win} onClose={() => setWin(false)} title="데이터베이스 만들기">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run("c", async () => { await post({ action: "create", name: name.trim() }); setName(""); setWin(false); await d.reload(); }, "만들었어요."); }}>
          <input value={name} onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))} maxLength={32} placeholder="이름 (영문 · 숫자 · _)"
            className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none focus:border-accent" />
          <button disabled={!name.trim() || busy === "c"} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "c" ? "만드는 중…" : "만들기"}</button>
        </form>
      </Modal>

      {d.data.databases.length === 0 ? <p className="px-2 text-sm text-muted">아직 만든 데이터베이스가 없어요.</p> : d.data.databases.map((x) => (
        <Card key={x.id} title={x.name}>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            {([["주소", `${x.host}:${x.port}`], ["데이터베이스 이름", x.name], ["사용자", x.username]] as const).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 rounded-2xl bg-white/[0.04] px-4 py-3"><span className="min-w-0 flex-1"><span className="block text-xs text-muted">{k}</span><span className="break-all font-mono">{v}</span></span><Copy text={v} /></div>
            ))}
            <div className="flex items-center gap-2 rounded-2xl bg-white/[0.04] px-4 py-3">
              <span className="min-w-0 flex-1"><span className="block text-xs text-muted">비밀번호</span><span className="break-all font-mono">{x.password ? (show[x.id] ? x.password : "••••••••••") : "-"}</span></span>
              {x.password && <button type="button" onClick={() => setShow({ ...show, [x.id]: !show[x.id] })} className="text-xs text-muted hover:text-white">{show[x.id] ? "숨기기" : "보기"}</button>}
              {x.password && <Copy text={x.password} />}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <button disabled={busy === `r${x.id}`} onClick={async () => { if (await ask.confirm("비밀번호를 새로 만들까요? 쓰던 프로그램의 비밀번호도 바꿔야 해요.")) void run(`r${x.id}`, async () => { await post({ action: "rotate", dbId: x.id }); await d.reload(); setShow({ ...show, [x.id]: true }); }, "비밀번호를 바꿨어요."); }}
              className="rounded-full border border-line px-3 py-1.5 font-semibold hover:border-white/40">비밀번호 새로 만들기</button>
            <button disabled={busy === `d${x.id}`} onClick={async () => { if (await ask.confirm(`${x.name} 을(를) 지울까요? 안의 데이터가 모두 사라지고 되돌릴 수 없어요.`)) void run(`d${x.id}`, async () => { await post({ action: "delete", dbId: x.id }); await d.reload(); }, "지웠어요."); }}
              className="rounded-full border border-line px-3 py-1.5 font-semibold text-muted hover:border-bad hover:text-bad">지우기</button>
          </div>
        </Card>
      ))}
    </div>
  );
}
