"use client";
import { useState } from "react";
import { dt } from "@/lib/api";
import { Button, Input, Field, Select, Badge, Copy, Loading, cx } from "@/components/ui";
import { Head, None, Create, Reveal, useCloud, box, area } from "../parts";

type S = { name: string; version: number; readAt: string | null; updatedAt: string };
export function Secrets() {
  const d = useCloud<S[]>("s=secrets"), [f, setF] = useState<{ name: string; value: string; edit: boolean } | null>(null), [see, setSee] = useState<string | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  return (
    <>
      <Head title="비밀 보관함"><Button onClick={() => setF({ name: "", value: "", edit: false })}>넣기</Button></Head>
      {d.data.length ? <div className={box}><ul className="divide-y divide-line text-sm">{d.data.map((s) => <li key={s.name} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"><span className="min-w-0 flex-1 truncate font-mono font-semibold">{s.name}</span><span className="text-xs text-muted">버전 {s.version}</span><span className="text-xs text-muted">{s.readAt ? `${dt(s.readAt)} 읽음` : "읽은 적 없음"}</span><span className="flex gap-3 text-xs text-muted"><button className="hover:text-white" onClick={() => setSee(s.name)}>보기</button><button className="hover:text-white" onClick={() => setF({ name: s.name, value: "", edit: true })}>바꾸기</button><button className="hover:text-bad" onClick={() => void d.del(`${s.name} 값을 지울까요?`, { do: "secret.delete", name: s.name })}>지우기</button></span></li>)}</ul></div> : <None>아직 보관한 값이 없어요.</None>}
      <Create open={!!f} onClose={() => setF(null)} title={f?.edit ? "값 바꾸기" : "비밀 값 넣기"} label="저장" busy={d.busy === "secret.put"} ready={!!f?.name && !!f.value} onSubmit={async () => { if (await d.act({ do: "secret.put", name: f!.name, value: f!.value }, "저장했어요.")) setF(null); }}>{f && <><Field label="이름"><Input autoFocus={!f.edit} disabled={f.edit} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="DISCORD_TOKEN" className="font-mono" /></Field><Field label="값"><textarea autoFocus={f.edit} rows={4} className={area} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} autoComplete="off" spellCheck={false} /></Field></>}</Create>
      <Reveal name={see} onClose={() => { setSee(null); void d.reload(); }} />
    </>
  );
}

const SC: [string, string][] = [["storage", "저장소"], ["data", "데이터"], ["queue", "대기열"], ["secrets", "비밀 보관함"], ["logs", "로그"], ["mail", "메일 보내기"]];
type K = { id: string; name: string; hint: string; scopes: string[]; ips: string[]; lastUsedAt: string | null; createdAt: string };
export function Keys({ api }: { api: string }) {
  const d = useCloud<K[]>("s=keys"), [mk, setMk] = useState(false), [f, setF] = useState({ name: "", scopes: ["storage"], ips: "" }), [key, setKey] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  return (
    <>
      <Head title="액세스 키"><Button onClick={() => setMk(true)}>키 만들기</Button></Head>
      {key && <div className="pop-in mb-4 rounded-3xl border border-accent/40 bg-accent/10 p-6"><b>지금 한 번만 보여요.</b><div className="mt-3 flex items-center gap-3 rounded-xl bg-black/40 px-4 py-3 font-mono text-sm"><span className="min-w-0 flex-1 break-all">{key}</span><Copy text={key} /></div><pre className="mt-3 overflow-x-auto rounded-xl bg-black/40 p-4 font-mono text-xs text-white/80">{`curl -T photo.png ${api}/v1/storage/my-files/photo.png \\\n  -H "Authorization: Bearer ${key.slice(0, 8)}…"`}</pre></div>}
      {d.data.length ? <div className={box}><ul className="divide-y divide-line text-sm">{d.data.map((k) => <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><span className="font-semibold">{k.name}</span><span className="font-mono text-xs text-muted">adk_…{k.hint}</span><span className="flex flex-wrap gap-1">{k.scopes.map((s) => <Badge key={s} tone="brand">{SC.find(([x]) => x === s)?.[1]}</Badge>)}{k.ips.length > 0 && <Badge>IP {k.ips.length}개</Badge>}</span><span className="ml-auto text-xs text-muted">{k.lastUsedAt ? `${dt(k.lastUsedAt)} 사용` : "쓴 적 없음"}</span><button className="text-xs text-muted hover:text-bad" onClick={() => void d.del(`"${k.name}" 키를 지울까요? 바로 못 쓰게 돼요.`, { do: "key.delete", id: k.id })}>지우기</button></li>)}</ul></div> : <None>아직 키가 없어요.</None>}
      <Create open={mk} onClose={() => setMk(false)} title="키 만들기" busy={d.busy === "key.create"} ready={!!f.name.trim() && !!f.scopes.length} onSubmit={async () => { const r = await d.act<{ key: string }>({ do: "key.create", name: f.name, scopes: f.scopes, ips: f.ips.split(/[\s,]+/).filter(Boolean) }, "만들었어요."); if (r) { setKey(r.key); setMk(false); setF({ name: "", scopes: ["storage"], ips: "" }); } }}>
        <Field label="이름"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div><div className="mb-2 text-sm text-muted">쓸 서비스</div><div className="flex flex-wrap gap-2">{SC.map(([k, l]) => { const on = f.scopes.includes(k); return <button type="button" key={k} aria-pressed={on} onClick={() => setF({ ...f, scopes: on ? f.scopes.filter((x) => x !== k) : [...f.scopes, k] })} className={cx("rounded-full border px-4 py-2 text-sm font-semibold transition", on ? "border-accent bg-accent/20" : "border-line text-muted hover:text-white")}>{l}</button>; })}</div></div>
        <Field label="허용할 IP (선택)"><Input value={f.ips} onChange={(e) => setF({ ...f, ips: e.target.value })} placeholder="203.0.113.5" /></Field>
      </Create>
    </>
  );
}

type Lg = { streams: string[]; rows: { id: string; stream: string; level: string; message: string; createdAt: string }[] };
const TONE: Record<string, string> = { error: "text-bad", warn: "text-warn", debug: "text-white/40", info: "text-[#8ab4ff]" };
export function Logs() {
  const [f, setF] = useState({ stream: "", level: "", q: "" }), d = useCloud<Lg>(`s=logs&stream=${f.stream}&level=${f.level}&q=${encodeURIComponent(f.q)}`);
  if (!d.data) return <Loading error={d.error} />;
  return (
    <>
      <Head title="로그" sub="7일 동안 보관해요."><Button variant="ghost" onClick={() => void d.reload()}>새로고침</Button><Button variant="ghost" onClick={() => void d.del(f.stream ? `${f.stream} 로그를 모두 지울까요?` : "로그를 모두 지울까요?", { do: "logs.clear", stream: f.stream || undefined })}>비우기</Button></Head>
      <div className="mb-4 flex flex-wrap gap-2"><Select aria-label="묶음" className="!w-44" value={f.stream} onChange={(e) => setF({ ...f, stream: e.target.value })}><option value="">모든 묶음</option>{d.data.streams.map((s) => <option key={s} value={s}>{s}</option>)}</Select><Select aria-label="단계" className="!w-36" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>{[["", "모든 단계"], ["error", "오류"], ["warn", "경고"], ["info", "정보"], ["debug", "디버그"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select><Input aria-label="검색" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="검색" className="!w-56" /></div>
      {d.data.rows.length ? <div className="max-h-[70vh] overflow-auto rounded-3xl border border-line bg-black/40 p-4 font-mono text-xs leading-relaxed">{d.data.rows.map((r) => <div key={r.id} className="flex gap-3 border-b border-white/5 py-1"><span className="shrink-0 text-white/40">{new Date(r.createdAt).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })}</span><span className={cx("w-10 shrink-0", TONE[r.level])}>{r.level}</span><span className="shrink-0 text-muted">{r.stream}</span><span className="min-w-0 whitespace-pre-wrap break-all">{r.message}</span></div>)}</div> : <None>{f.q || f.level || f.stream ? "찾는 로그가 없어요." : "아직 로그가 없어요. 액세스 키로 보내면 여기에 나와요."}</None>}
    </>
  );
}
