"use client";
import { useState } from "react";
import { dt } from "@/lib/api";
import { Button, Input, Field, Select, Badge, Loading, toast } from "@/components/ui";
import { Head, None, Create, useCloud, box, area } from "../parts";

type Q = { id: string; name: string; hideSec: number; maxTries: number; waiting: number; working: number; dead: number };
type Msg = { id: string; body: string; tries: number; dead: boolean; createdAt: string };
export function Queue() {
  const d = useCloud<Q[]>("s=queue"), [open, setOpen] = useState<string | null>(null), [mk, setMk] = useState(false), [f, setF] = useState({ name: "", hideSec: 30, maxTries: 5 });
  if (!d.data) return <Loading error={d.error} />;
  const q = d.data.find((x) => x.name === open);
  if (q) return <QueueView q={q} reload={d.reload} back={() => { setOpen(null); void d.reload(); }} />;
  return (
    <>
      <Head title="대기열"><Button onClick={() => setMk(true)}>대기열 만들기</Button></Head>
      {d.data.length ? <ul className="stagger grid gap-3 sm:grid-cols-2">{d.data.map((x) => <li key={x.id}><button onClick={() => setOpen(x.name)} className="w-full rounded-2xl border border-line bg-white/[0.03] p-5 text-left transition hover:border-accent/50"><span className="block text-lg font-bold">{x.name}</span><span className="mt-2 flex gap-4 text-sm text-muted"><span>대기 {x.waiting}</span><span>처리 중 {x.working}</span><span className={x.dead ? "text-bad" : ""}>실패 {x.dead}</span></span></button></li>)}</ul> : <None>아직 대기열이 없어요.</None>}
      <Create open={mk} onClose={() => setMk(false)} title="대기열 만들기" busy={d.busy === "queue.create"} ready={f.name.length >= 3} onSubmit={async () => { if (await d.act({ do: "queue.create", ...f }, "만들었어요.")) { setMk(false); setF({ name: "", hideSec: 30, maxTries: 5 }); } }}>
        <Field label="이름 (영문 소문자, 숫자, -)"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.toLowerCase() })} placeholder="jobs" maxLength={40} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="처리 시간"><Select aria-label="처리 시간" value={f.hideSec} onChange={(e) => setF({ ...f, hideSec: Number(e.target.value) })}>{[[10, "10초"], [30, "30초"], [60, "1분"], [300, "5분"], [1800, "30분"], [3600, "1시간"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field><Field label="다시 시도"><Select aria-label="다시 시도" value={f.maxTries} onChange={(e) => setF({ ...f, maxTries: Number(e.target.value) })}>{[1, 3, 5, 10].map((v) => <option key={v} value={v}>{v}번</option>)}</Select></Field></div>
      </Create>
    </>
  );
}
function QueueView({ q, reload, back }: { q: Q; reload: () => Promise<unknown>; back: () => void }) {
  const d = useCloud<Msg[]>(`s=messages&name=${encodeURIComponent(q.name)}`), [v, setV] = useState("");
  const act = async (b: Record<string, unknown>, ok: string) => { const r = await d.act(b, ok); await reload(); return r; };
  return (
    <>
      <button onClick={back} className="mb-2 text-sm text-muted hover:text-white">← 대기열</button>
      <Head title={q.name} sub={`대기 ${q.waiting} · 처리 중 ${q.working} · 실패 ${q.dead}`}>{q.dead > 0 && <Button variant="ghost" onClick={() => void act({ do: "queue.retry", name: q.name }, "다시 넣었어요.")}>실패한 것 다시</Button>}<Button variant="ghost" onClick={() => void d.del("메시지를 모두 비울까요?", { do: "queue.purge", name: q.name }).then(reload)}>비우기</Button><Button variant="ghost" onClick={() => void d.del(`"${q.name}" 대기열을 지울까요?`, { do: "queue.delete", name: q.name }).then(reload)}>지우기</Button></Head>
      <form className={`${box} mb-4 flex gap-2`} onSubmit={(e) => { e.preventDefault(); void act({ do: "queue.send", name: q.name, body: v }, "보냈어요.").then((r) => { if (r) setV(""); }); }}><Input aria-label="메시지" value={v} onChange={(e) => setV(e.target.value)} placeholder="메시지" className="font-mono" /><Button disabled={!v} loading={d.busy === "queue.send"}>보내기</Button></form>
      <div className={box}><ul className="divide-y divide-line text-sm">{(d.data ?? []).map((m) => <li key={m.id} className="flex items-center gap-3 py-2.5"><span className="min-w-0 flex-1 truncate font-mono text-xs">{m.body}</span>{m.dead && <Badge tone="bad">실패</Badge>}{m.tries > 0 && <span className="text-xs text-muted">{m.tries}번 시도</span>}<span className="text-xs text-muted">{dt(m.createdAt)}</span></li>)}{d.data?.length === 0 && <li className="py-8 text-center text-muted">비어 있어요.</li>}</ul></div>
    </>
  );
}

type Item = { key: string; value: unknown; expiresAt: string | null; updatedAt: string };
export function Data() {
  const d = useCloud<{ name: string; items: number }[]>("s=data"), [open, setOpen] = useState<string | null>(null), [mk, setMk] = useState(false), [n, setN] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  if (open) return <Table name={open} back={() => { setOpen(null); void d.reload(); }} />;
  return (
    <>
      <Head title="데이터"><Button onClick={() => setMk(true)}>표 만들기</Button></Head>
      {d.data.length ? <ul className="stagger grid gap-3 sm:grid-cols-3">{d.data.map((x) => <li key={x.name}><button onClick={() => setOpen(x.name)} className="w-full rounded-2xl border border-line bg-white/[0.03] p-5 text-left transition hover:border-accent/50"><span className="block truncate text-lg font-bold">{x.name}</span><span className="text-sm text-muted">{x.items.toLocaleString()}개</span></button></li>)}</ul> : <None>아직 표가 없어요.</None>}
      <Create open={mk} onClose={() => setMk(false)} title="표 만들기" ready={/^[a-z0-9][a-z0-9_-]{1,38}[a-z0-9]$/.test(n)} label="다음" onSubmit={() => { setMk(false); setOpen(n); setN(""); }}><Field label="이름 (영문 소문자, 숫자, -)"><Input autoFocus value={n} onChange={(e) => setN(e.target.value.toLowerCase())} placeholder="users" maxLength={40} /></Field></Create>
    </>
  );
}
function Table({ name, back }: { name: string; back: () => void }) {
  const [prefix, setPrefix] = useState(""), d = useCloud<{ items: Item[]; next: string | null }>(`s=items&table=${encodeURIComponent(name)}&prefix=${encodeURIComponent(prefix)}`), [f, setF] = useState<{ key: string; value: string; ttl: string } | null>(null);
  const save = async () => { let value: unknown; try { value = JSON.parse(f!.value); } catch { value = f!.value; } if (await d.act({ do: "data.put", table: name, key: f!.key, value, ttl: Number(f!.ttl) || undefined }, "저장했어요.")) setF(null); };
  return (
    <>
      <button onClick={back} className="mb-2 text-sm text-muted hover:text-white">← 데이터</button>
      <Head title={name}><Button variant="ghost" onClick={() => void d.del(`"${name}" 표를 모두 지울까요?`, { do: "data.delete", table: name }).then(() => toast)}>지우기</Button><Button onClick={() => setF({ key: "", value: "", ttl: "" })}>넣기</Button></Head>
      <Input aria-label="키 찾기" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="키 앞글자로 찾기" className="mb-4 !w-64" />
      {!d.data ? <Loading error={d.error} /> : <div className={box}><ul className="divide-y divide-line text-sm">{d.data.items.map((x) => <li key={x.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"><span className="w-40 truncate font-semibold">{x.key}</span><span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{JSON.stringify(x.value)}</span>{x.expiresAt && <span className="text-xs text-muted">{dt(x.expiresAt)}까지</span>}<span className="flex gap-3 text-xs text-muted"><button className="hover:text-white" onClick={() => setF({ key: x.key, value: JSON.stringify(x.value, null, 2), ttl: "" })}>고치기</button><button className="hover:text-bad" onClick={() => void d.del(`${x.key} 값을 지울까요?`, { do: "data.delete", table: name, key: x.key })}>지우기</button></span></li>)}{!d.data.items.length && <li className="py-8 text-center text-muted">비어 있어요.</li>}</ul></div>}
      <Create open={!!f} onClose={() => setF(null)} title="값 넣기" label="저장" ready={!!f?.key && !!f.value} busy={d.busy === "data.put"} onSubmit={() => void save()}>{f && <><Field label="키"><Input autoFocus value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} maxLength={300} /></Field><Field label="값 (글자나 JSON)"><textarea rows={6} className={area} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field><Field label="보관"><Select aria-label="보관" value={f.ttl} onChange={(e) => setF({ ...f, ttl: e.target.value })}>{[["", "계속"], ["3600", "1시간"], ["86400", "하루"], ["604800", "7일"], ["2592000", "30일"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field></>}</Create>
    </>
  );
}
