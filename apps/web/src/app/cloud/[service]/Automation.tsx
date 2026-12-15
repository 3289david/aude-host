"use client";
import { useState } from "react";
import { dt } from "@/lib/api";
import { Button, Input, Field, Select, Toggle, Badge, Loading, Modal, toast, cx } from "@/components/ui";
import { Head, None, Create, useCloud, box, area } from "../parts";

type C = { id: string; name: string; cron: string; url: string; method: string; enabled: boolean; nextAt: string | null; lastAt: string | null; lastStatus: number | null };
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
/** cron → 사람이 읽는 말 */
function human(c: string) {
  const [m, h, d, mo, w] = c.split(/\s+/); const n = (x?: string) => /^\d+$/.test(x ?? "");
  if (d === "*" && mo === "*" && w === "*") { if (/^\*\/\d+$/.test(m!) && h === "*") return `${m!.slice(2)}분마다`; if (m === "*" && h === "*") return "1분마다"; if (n(m) && h === "*") return `매시간 ${m}분`; if (n(m) && n(h)) return `매일 ${h}:${m!.padStart(2, "0")}`; }
  if (d === "*" && mo === "*" && n(w) && n(m) && n(h)) return `매주 ${DAYS[Number(w) % 7]}요일 ${h}:${m!.padStart(2, "0")}`;
  return c;
}
const BLANK = { name: "", url: "", method: "POST" as "GET" | "POST", kind: "5", hour: "9", minute: "0", day: "1", cron: "*/5 * * * *", auth: "", body: "" };
export function Cron() {
  const d = useCloud<C[]>("s=cron"), [mk, setMk] = useState(false), [f, setF] = useState(BLANK), [log, setLog] = useState<C | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  const cron = f.kind === "day" ? `${f.minute} ${f.hour} * * *` : f.kind === "week" ? `${f.minute} ${f.hour} * * ${f.day}` : f.kind === "hour" ? "0 * * * *" : f.kind === "own" ? f.cron : f.kind === "1" ? "* * * * *" : `*/${f.kind} * * * *`;
  const time = <div className="grid grid-cols-2 gap-3"><Select aria-label="시" value={f.hour} onChange={(e) => setF({ ...f, hour: e.target.value })}>{Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{i}시</option>)}</Select><Select aria-label="분" value={f.minute} onChange={(e) => setF({ ...f, minute: e.target.value })}>{[0, 10, 20, 30, 40, 50].map((i) => <option key={i} value={i}>{i}분</option>)}</Select></div>;
  return (
    <>
      <Head title="예약 실행"><Button onClick={() => setMk(true)}>예약 만들기</Button></Head>
      {d.data.length ? <ul className="stagger space-y-3">{d.data.map((c) => { const ok = c.lastStatus !== null && c.lastStatus >= 200 && c.lastStatus < 400; return (
        <li key={c.id} className="rounded-2xl border border-line bg-white/[0.03] p-5"><div className="flex flex-wrap items-center gap-3"><span className="text-lg font-bold">{c.name}</span><Badge tone="brand">{human(c.cron)}</Badge>{c.lastAt && <Badge tone={ok ? "ok" : "bad"}>{ok ? "성공" : c.lastStatus ? `오류 ${c.lastStatus}` : "연결 실패"}</Badge>}<span className="ml-auto"><Toggle checked={c.enabled} onChange={(v) => void d.act({ do: "cron.set", id: c.id, on: v }, v ? "켰어요." : "껐어요.")} label="" /></span></div>
          <div className="mt-1 truncate font-mono text-xs text-muted">{c.method} {c.url}</div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted"><span>{c.nextAt ? `다음 ${dt(c.nextAt)}` : "멈춤"}</span><button className="hover:text-white" onClick={() => void (async () => { const r = await d.act<{ ok: boolean; status: number; error: string | null }>({ do: "cron.run", id: c.id }); if (r) (r.ok ? toast.ok(`성공했어요. (${r.status})`) : toast.err(new Error(r.error ?? `오류 ${r.status}`))); })()}>지금 실행</button><button className="hover:text-white" onClick={() => setLog(c)}>기록</button><button className="hover:text-bad" onClick={() => void d.del(`"${c.name}" 예약을 지울까요?`, { do: "cron.delete", id: c.id })}>지우기</button></div></li>); })}</ul> : <None>아직 예약이 없어요.</None>}
      <Create open={mk} onClose={() => setMk(false)} title="예약 만들기" busy={d.busy === "cron.create"} ready={!!f.name.trim() && f.url.startsWith("https://")} onSubmit={async () => { if (await d.act({ do: "cron.create", name: f.name, cron, url: f.url, method: f.method, auth: f.auth || undefined, body: f.body || undefined }, "만들었어요.")) { setMk(false); setF(BLANK); } }}>
        <Field label="이름"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="주기"><Select aria-label="주기" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{[["1", "1분마다"], ["5", "5분마다"], ["10", "10분마다"], ["30", "30분마다"], ["hour", "매시간"], ["day", "매일"], ["week", "매주"], ["own", "직접 적기"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        {f.kind === "week" && <Select aria-label="요일" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}>{DAYS.map((x, i) => <option key={x} value={i}>{x}요일</option>)}</Select>}
        {(f.kind === "day" || f.kind === "week") && time}
        {f.kind === "own" && <Input aria-label="cron" value={f.cron} onChange={(e) => setF({ ...f, cron: e.target.value })} className="font-mono" />}
        <div className="grid grid-cols-[110px_1fr] items-end gap-3"><Field label="방식"><Select aria-label="방식" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as "GET" })}><option value="POST">POST</option><option value="GET">GET</option></Select></Field><Field label="주소"><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></Field></div>
        {f.method === "POST" && <Field label="보낼 내용 (선택)"><textarea rows={3} className={area} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder='{"job":"backup"}' /></Field>}
        <Field label="Authorization 헤더 (선택)"><Input value={f.auth} onChange={(e) => setF({ ...f, auth: e.target.value })} placeholder="Bearer …" autoComplete="off" /></Field>
      </Create>
      <Runs c={log} onClose={() => setLog(null)} />
    </>
  );
}
function Runs({ c, onClose }: { c: C | null; onClose: () => void }) {
  const d = useCloud<{ id: string; status: number; ms: number; error: string | null; createdAt: string }[]>(c ? `s=runs&id=${c.id}` : null);
  return <Modal open={!!c} onClose={onClose} title={c?.name ?? ""}><ul className="max-h-96 divide-y divide-line overflow-y-auto text-sm">{(d.data ?? []).map((r) => <li key={r.id} className="flex items-center gap-3 py-2.5"><Badge tone={r.status >= 200 && r.status < 400 ? "ok" : "bad"}>{r.status || "실패"}</Badge><span className="min-w-0 flex-1 truncate text-xs text-muted">{r.error ?? `${r.ms}ms`}</span><span className="text-xs text-muted">{dt(r.createdAt)}</span></li>)}{d.data?.length === 0 && <li className="py-6 text-center text-muted">아직 기록이 없어요.</li>}</ul></Modal>;
}

type M = { id: string; name: string; url: string; everyMin: number; enabled: boolean; up: boolean | null; uptime: number | null; avgMs: number | null; downSince: string | null; bars: (boolean | null)[] };
export function Monitor() {
  const d = useCloud<M[]>("s=monitor"), [mk, setMk] = useState(false), [f, setF] = useState({ name: "", url: "", everyMin: 5 });
  if (!d.data) return <Loading error={d.error} />;
  return (
    <>
      <Head title="상태 확인" sub="멈추거나 다시 열리면 메일로 알려요."><Button onClick={() => setMk(true)}>추가하기</Button></Head>
      {d.data.length ? <ul className="stagger space-y-3">{d.data.map((m) => (
        <li key={m.id} className={box}><div className="flex flex-wrap items-center gap-3"><span className="text-lg font-bold">{m.name}</span><Badge tone={!m.enabled ? "muted" : m.up === null ? "brand" : m.up ? "ok" : "bad"}>{!m.enabled ? "꺼짐" : m.up === null ? "확인 중" : m.up ? "정상" : "멈춤"}</Badge><span className="ml-auto"><Toggle checked={m.enabled} onChange={(v) => void d.act({ do: "monitor.set", id: m.id, on: v }, v ? "켰어요." : "껐어요.")} label="" /></span></div>
          <div className="mt-1 truncate font-mono text-xs text-muted">{m.url}</div>
          <div className="mt-4 flex h-8 items-stretch gap-[2px]" role="img" aria-label="최근 24시간">{m.bars.map((b, i) => <span key={i} className={cx("flex-1 rounded-sm", b === null ? "bg-white/[0.06]" : b ? "bg-ok/80" : "bg-bad")} />)}</div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted"><span>30일 {m.uptime === null ? "-" : `${m.uptime}%`}</span><span>평균 {m.avgMs === null ? "-" : `${m.avgMs}ms`}</span><span>{m.everyMin}분마다</span>{m.up === false && m.downSince && <span className="text-bad">{dt(m.downSince)}부터 멈춤</span>}<button className="ml-auto hover:text-bad" onClick={() => void d.del(`"${m.name}"을(를) 지울까요?`, { do: "monitor.delete", id: m.id })}>지우기</button></div></li>
      ))}</ul> : <None>아직 확인하는 사이트가 없어요.</None>}
      <Create open={mk} onClose={() => setMk(false)} title="상태 확인 추가" busy={d.busy === "monitor.create"} ready={!!f.name.trim() && f.url.startsWith("https://")} onSubmit={async () => { if (await d.act({ do: "monitor.create", ...f }, "추가했어요.")) { setMk(false); setF({ name: "", url: "", everyMin: 5 }); } }}>
        <Field label="이름"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="주소"><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></Field>
        <Field label="주기"><Select aria-label="주기" value={f.everyMin} onChange={(e) => setF({ ...f, everyMin: Number(e.target.value) })}>{[1, 5, 10, 30, 60].map((x) => <option key={x} value={x}>{x}분마다</option>)}</Select></Field>
      </Create>
    </>
  );
}
