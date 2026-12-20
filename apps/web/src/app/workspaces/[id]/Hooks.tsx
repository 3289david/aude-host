"use client";
import { useEffect, useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Input, Copy, Modal, Loading, useApi, useAction, Badge, ask } from "@/components/ui";

type Hook = { id: string; url: string; lastStatus: number | null; lastAt: string | null };
type Delivery = { id: string; eventId: string; attempts: number; lastStatus: number | null; nextAt: string; deliveredAt: string | null; failedAt: string | null; createdAt: string };

/** 감사 기록을 회사 보안 시스템으로 보내는 웹훅 (기업). 실패하면 자동으로 다시 보낸다 */
export function Hooks({ workspaceId }: { workspaceId: string }) {
  const url = `/api/workspaces/${workspaceId}/hooks`;
  const d = useApi<Hook[]>(url);
  const { busy, run } = useAction();
  const [v, setV] = useState(""), [secret, setSecret] = useState(""), [open, setOpen] = useState<Hook | null>(null);
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <h2 className="text-lg font-bold">감사 기록 웹훅</h2>
      <p className="mt-1 text-sm text-muted">기록이 생길 때마다 보안 시스템(SIEM)으로 보내요. 실패하면 12시간 동안 8번까지 다시 보내요.</p>
      <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); void run("add", async () => { const r = await api<{ secret: string }>(url, { body: { url: v } }); setSecret(r.secret); setV(""); await d.reload(); }, "웹훅을 넣었어요."); }}>
        <Input value={v} onChange={(e) => setV(e.target.value)} placeholder="https://logs.company.co.kr/audest" /><Button loading={busy === "add"} disabled={!v.startsWith("https://")}>웹훅 넣기</Button>
      </form>
      {secret && <div className="mt-3 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm">서명 키예요. 지금 한 번만 보여요. <code>X-Audest-Signature-V2</code>의 <code>v1</code> 은 <code>HMAC-SHA256(키, 시각.본문)</code> 이에요.<div className="mt-2 flex items-center gap-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{secret}</span><Copy text={secret} /></div></div>}
      <ul className="mt-3 divide-y divide-line text-sm">{(d.data ?? []).map((h) => (
        <li key={h.id} className="flex flex-wrap items-center gap-3 py-2">
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{h.url}</span>
          {h.lastAt && <><Badge tone={h.lastStatus && h.lastStatus < 300 ? "ok" : "bad"}>{h.lastStatus || "연결 실패"}</Badge><span className="text-xs text-muted">{dt(h.lastAt)}</span></>}
          <Button size="sm" variant="ghost" loading={busy === `t${h.id}`} onClick={() => void run(`t${h.id}`, async () => { const r = await api<{ ok: boolean; status: number }>(url, { method: "PATCH", body: { test: h.id } }); await d.reload(); if (!r.ok) throw new Error(`받는 쪽이 ${r.status || "응답 없음"} 으로 답했어요.`); }, "시험 이벤트를 보냈어요.")}>시험</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(h)}>보낸 기록</Button>
          <button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (!(await ask.confirm("이 웹훅을 지울까요?"))) return; await run(h.id, async () => { await api(url, { method: "DELETE", body: { hookId: h.id } }); await d.reload(); }, "지웠어요."); })()}>지우기</button>
        </li>))}</ul>
      <Modal open={!!open} onClose={() => setOpen(null)} title="보낸 기록">{open && <Deliveries url={url} hook={open} />}</Modal>
    </section>
  );
}

function Deliveries({ url, hook }: { url: string; hook: Hook }) {
  const [list, setList] = useState<Delivery[] | null>(null), [err, setErr] = useState<string | null>(null), [n, setN] = useState(0);
  const { busy, run } = useAction();
  useEffect(() => { void api<Delivery[]>(url, { method: "PATCH", body: { deliveries: hook.id } }).then(setList, (e: Error) => setErr(e.message)); }, [url, hook.id, n]);
  if (!list) return <Loading error={err} />;
  if (!list.length) return <p className="text-sm text-muted">아직 보낸 기록이 없어요.</p>;
  return (
    <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto text-sm">
      {list.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
          <span className="w-32 shrink-0 text-xs text-muted">{dt(x.createdAt)}</span>
          <Badge tone={x.deliveredAt ? "ok" : x.failedAt ? "bad" : "warn"}>{x.deliveredAt ? "보냄" : x.failedAt ? "실패" : "다시 보낼 예정"}</Badge>
          <span className="text-xs text-muted">{x.attempts}번 · {x.lastStatus ?? "-"}</span>
          {!x.deliveredAt && <Button size="sm" variant="ghost" className="ml-auto" loading={busy === x.id} onClick={() => void run(x.id, async () => { await api(url, { method: "PATCH", body: { retry: x.id } }); setN(n + 1); }, "다시 보냈어요.")}>지금 보내기</Button>}
        </li>
      ))}
    </ul>
  );
}
