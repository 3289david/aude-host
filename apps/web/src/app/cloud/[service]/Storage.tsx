"use client";
import { useRef, useState } from "react";
import { dt } from "@/lib/api";
import { Button, Input, Field, Toggle, Badge, Copy, Loading, toast, cx } from "@/components/ui";
import { Head, None, Create, useCloud, box } from "../parts";
import { size } from "../services";

type B = { name: string; public: boolean; files: number; bytes: number };
type L = { buckets: B[]; used: { bytes: number }; limits: { storageMb: number; fileMb: number } };
type O = { public: boolean; files: { key: string; size: number; type: string; createdAt: string }[]; next: string | null };
export function Storage({ api }: { api: string }) {
  const d = useCloud<L>("s=storage"), [open, setOpen] = useState<string | null>(null), [mk, setMk] = useState(false), [f, setF] = useState({ name: "", public: false });
  if (!d.data) return <Loading error={d.error} />;
  if (open) return <Files api={api} bucket={open} maxMb={d.data.limits.fileMb} back={() => { setOpen(null); void d.reload(); }} />;
  return (
    <>
      <Head title="저장소" sub={`${size(d.data.used.bytes)} / ${size(d.data.limits.storageMb * 1048576)}`}><Button onClick={() => setMk(true)}>저장소 만들기</Button></Head>
      {d.data.buckets.length ? <ul className="stagger grid gap-3 sm:grid-cols-2">{d.data.buckets.map((b) => <li key={b.name}><button onClick={() => setOpen(b.name)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white/[0.03] p-5 text-left transition hover:border-accent/50"><span className="min-w-0 flex-1"><span className="block truncate text-lg font-bold">{b.name}</span><span className="text-sm text-muted">{b.files.toLocaleString()}개 · {size(b.bytes)}</span></span><Badge tone={b.public ? "warn" : "muted"}>{b.public ? "공개" : "비공개"}</Badge></button></li>)}</ul> : <None>아직 저장소가 없어요.</None>}
      <Create open={mk} onClose={() => setMk(false)} title="저장소 만들기" busy={d.busy === "bucket.create"} ready={f.name.length >= 3} onSubmit={async () => { if (await d.act({ do: "bucket.create", ...f }, "만들었어요.")) { setMk(false); setF({ name: "", public: false }); } }}>
        <Field label="이름 (영문 소문자, 숫자, -)"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.toLowerCase() })} placeholder="my-files" maxLength={40} /></Field>
        <Toggle checked={f.public} onChange={(v) => setF({ ...f, public: v })} label="링크를 아는 누구나 볼 수 있어요" />
      </Create>
    </>
  );
}
function Files({ api, bucket, maxMb, back }: { api: string; bucket: string; maxMb: number; back: () => void }) {
  const [prefix, setPrefix] = useState(""), [drag, setDrag] = useState(false), [up, setUp] = useState<string | null>(null), file = useRef<HTMLInputElement>(null);
  const d = useCloud<O>(`s=objects&bucket=${encodeURIComponent(bucket)}&prefix=${encodeURIComponent(prefix)}`);
  const link = (k: string) => `${api}/files/${bucket}/${k.split("/").map(encodeURIComponent).join("/")}`;
  const send = async (list: FileList | null) => {
    const all = [...(list ?? [])]; let ok = 0;
    for (const [i, x] of all.entries()) {
      setUp(`${i + 1} / ${all.length}`);
      if (x.size > maxMb * 1048576) { toast.err(new Error(`${x.name}: ${maxMb}MB까지 올릴 수 있어요.`)); continue; }
      const r = await fetch(`/api/cloud/files?bucket=${encodeURIComponent(bucket)}&key=${encodeURIComponent(prefix.endsWith("/") ? prefix + x.name : x.name)}`, { method: "PUT", body: x, headers: { "content-type": x.type || "application/octet-stream" } }).catch(() => null);
      if (r?.ok) ok++; else toast.err(new Error(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? `${x.name}을(를) 올리지 못했어요.`));
    }
    setUp(null); if (ok) { toast.ok(`${ok}개를 올렸어요.`); await d.reload(); }
  };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={(e) => { e.preventDefault(); setDrag(false); void send(e.dataTransfer.files); }}>
      <button onClick={back} className="mb-2 text-sm text-muted hover:text-white">← 저장소</button>
      <Head title={bucket}><Button variant="ghost" onClick={() => void (async () => { await d.del(`"${bucket}" 저장소와 안의 파일을 모두 지울까요?`, { do: "bucket.delete", name: bucket }).catch(() => undefined); if (d.data) { const r = await fetch(`/api/cloud?s=objects&bucket=${encodeURIComponent(bucket)}`); if (r.status === 404) back(); } })()}>지우기</Button><Button loading={!!up} onClick={() => file.current?.click()}>{up ?? "올리기"}</Button></Head>
      <input ref={file} type="file" multiple className="hidden" onChange={(e) => { void send(e.target.files); e.target.value = ""; }} />
      {!d.data ? <Loading error={d.error} /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4"><Input aria-label="파일 찾기" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="앞글자로 찾기" className="!w-64" /><Toggle checked={d.data.public} onChange={(v) => void d.act({ do: "bucket.public", name: bucket, on: v }, v ? "공개했어요." : "비공개로 바꿨어요.")} label="공개" /></div>
          <div className={cx(box, "transition", drag && "border-accent bg-accent/10")}>
            {d.data.files.length ? <ul className="divide-y divide-line text-sm">{d.data.files.map((o) => (
              <li key={o.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"><span className="min-w-0 flex-1 truncate font-semibold">{o.key}</span><span className="text-xs text-muted">{size(o.size)}</span><span className="hidden text-xs text-muted sm:inline">{dt(o.createdAt)}</span>
                <span className="flex items-center gap-3 text-xs text-muted">{d.data!.public && <Copy text={link(o.key)} />}<a className="hover:text-white" href={`/api/cloud/files?bucket=${encodeURIComponent(bucket)}&key=${encodeURIComponent(o.key)}`}>받기</a><button className="hover:text-bad" onClick={() => void d.del(`${o.key} 파일을 지울까요?`, { do: "object.delete", bucket, key: o.key })}>지우기</button></span></li>
            ))}</ul> : <p className="py-10 text-center text-sm text-muted">{prefix ? "찾는 파일이 없어요." : "파일을 여기로 끌어다 놓으세요."}</p>}
            {d.data.next && <p className="pt-3 text-center text-xs text-muted">앞글자로 찾으면 나머지도 볼 수 있어요.</p>}
          </div>
        </>
      )}
    </div>
  );
}
