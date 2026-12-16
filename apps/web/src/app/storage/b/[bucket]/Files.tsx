"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Field, Input, Loading, Modal, Select, Toggle, Copy, useApi, useAction, ask, toast, cx } from "@/components/ui";
import { size } from "../../size";
import { upload } from "./upload";

type F = { key: string; size: number; type: string; createdAt: string; url?: string; thumb?: string };
type D = { bucket: { name: string; public: boolean; cors: { origins: string[] }[]; expireDays: number | null }; folders: string[]; files: F[]; next: string | null };
type Up = { id: number; name: string; ratio: number; state: "wait" | "run" | "done" | "fail"; error?: string; stop: AbortController };
const FolderIcon = () => <svg viewBox="0 0 24 24" className="h-5 w-5 text-accent" fill="currentColor" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6a2 2 0 0 1 1.4.6L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" /></svg>;
const FileIcon = () => <svg viewBox="0 0 24 24" className="h-5 w-5 text-white/40" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 3h8l5 5v13H6z" /><path d="M14 3v5h5" /></svg>;
let seq = 0;

export function Files({ bucket }: { bucket: string }) {
  const router = useRouter(), [prefix, setPrefix] = useState(""), [after, setAfter] = useState<string[]>([]), [pick, setPick] = useState<string[]>([]), [drag, setDrag] = useState(false), [ups, setUps] = useState<Up[]>([]), [see, setSee] = useState<F | null>(null), [set, setSet] = useState(false);
  const q = new URLSearchParams({ bucket, prefix, ...(after.length ? { after: after[after.length - 1]! } : {}) }), d = useApi<D>(`/api/storage?${q}`), { busy, run } = useAction(), file = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null);
  const reload = useRef(d.reload); reload.current = d.reload;
  useEffect(() => { setPick([]); }, [prefix, after]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (ups.some((u) => u.state === "run" || u.state === "wait")) e.preventDefault(); }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [ups]);
  const go = (p: string) => { setPrefix(p); setAfter([]); }, act = (b: Record<string, unknown>) => api("/api/storage", { body: { bucket, ...b } });
  /** 파일과 폴더 올리기: 셋씩 함께 */
  const add = async (list: { f: File; path: string }[]) => {
    const at = prefix, jobs = list.filter((x) => x.f.name !== ".DS_Store").map((x) => ({ ...x, u: { id: ++seq, name: x.path, ratio: 0, state: "wait", stop: new AbortController() } as Up })); if (!jobs.length) return; setUps((o) => [...o.filter((u) => u.state !== "done"), ...jobs.map((j) => j.u)]);
    const set = (id: number, p: Partial<Up>) => setUps((o) => o.map((u) => (u.id === id ? { ...u, ...p } : u))); let i = 0;
    const work = async () => { for (let j = jobs[i++]; j; j = jobs[i++]) { if (j.u.stop.signal.aborted) continue; set(j.u.id, { state: "run" }); try { await upload(bucket, at + j.path, j.f, (ratio) => set(j!.u.id, { ratio }), j.u.stop.signal); set(j.u.id, { state: "done", ratio: 1 }); } catch (e) { set(j.u.id, { state: "fail", error: (e as Error).name === "AbortError" ? "취소" : (e as Error).message }); } } };
    await Promise.all([work(), work(), work()]); await reload.current(); setTimeout(() => setUps((o) => o.filter((u) => u.state !== "done")), 3000);
  };
  const drop = async (items: DataTransferItemList) => {
    const out: { f: File; path: string }[] = [], walk = async (e: FileSystemEntry, p: string): Promise<void> => { if (e.isFile) out.push({ f: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)), path: p + e.name }); else { const r = (e as FileSystemDirectoryEntry).createReader(); for (;;) { const b = await new Promise<FileSystemEntry[]>((ok, no) => r.readEntries(ok, no)); if (!b.length) break; for (const x of b) await walk(x, `${p}${e.name}/`); } } };
    for (const e of [...items].map((x) => x.webkitGetAsEntry()).filter((x): x is FileSystemEntry => !!x)) await walk(e, ""); await add(out);
  };
  const del = async (keys: string[]) => { if (await ask.confirm(`${keys.length === 1 ? keys[0]!.slice(prefix.length) : `${keys.length}개`}를 지울까요? 되돌릴 수 없어요.`)) await run("del", async () => { await act({ do: "delete", keys: keys.filter((k) => !k.endsWith("/")), prefixes: keys.filter((k) => k.endsWith("/")) }); setPick([]); setSee(null); await d.reload(); }, "지웠어요."); };
  const save = async (key: string) => { const r = await run("dl", async () => { const { url } = await api<{ url: string }>("/api/storage", { body: { do: "link", bucket, key, seconds: 300, download: true } }); window.location.href = url; }); return r; };
  if (!d.data && d.error) return <Loading error={d.error} />;
  const crumbs = prefix.split("/").filter(Boolean), files = (d.data?.files ?? []).filter((f) => f.key !== prefix), folders = d.data?.folders ?? [], all = [...folders, ...files.map((f) => f.key)], active = ups.filter((u) => u.state !== "done");
  const toggle = (k: string, on: boolean) => setPick(on ? [...pick, k] : pick.filter((x) => x !== k)), box = (k: string) => <input type="checkbox" aria-label={`${k} 고르기`} checked={pick.includes(k)} onChange={(e) => toggle(k, e.target.checked)} className="h-4 w-4 shrink-0 accent-[#8b6cff]" />;
  return (
    <div className="mx-auto max-w-5xl" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={(e) => { e.preventDefault(); setDrag(false); void drop(e.dataTransfer.items); }}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <nav aria-label="위치" className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xl font-extrabold"><Link href="/storage" className="text-muted hover:text-white">저장소</Link><span className="text-white/20">/</span><button onClick={() => go("")} className={cx(crumbs.length ? "text-muted hover:text-white" : "")}>{bucket}</button>{crumbs.map((c, i) => <span key={i} className="flex items-center gap-1.5"><span className="text-white/20">/</span><button onClick={() => go(`${crumbs.slice(0, i + 1).join("/")}/`)} className={cx(i < crumbs.length - 1 && "text-muted hover:text-white")}>{c}</button></span>)}</nav>
        <Button variant="ghost" onClick={() => setSet(true)}>설정</Button><Button variant="ghost" onClick={() => void (async () => { const n = (await ask.prompt("폴더 이름", "", { ok: "만들기" }))?.trim().replace(/^\/+|\/+$/g, ""); if (n) await run("fd", async () => { await act({ do: "folder", key: `${prefix}${n}/` }); await d.reload(); }, "만들었어요."); })()}>새 폴더</Button><Button variant="ghost" onClick={() => dir.current?.click()}>폴더 올리기</Button><Button onClick={() => file.current?.click()}>올리기</Button>
      </div>
      <input ref={file} type="file" multiple className="hidden" onChange={(e) => { void add([...(e.target.files ?? [])].map((f) => ({ f, path: f.name }))); e.target.value = ""; }} />
      <input ref={dir} type="file" multiple className="hidden" {...({ webkitdirectory: "" } as object)} onChange={(e) => { void add([...(e.target.files ?? [])].map((f) => ({ f, path: f.webkitRelativePath || f.name }))); e.target.value = ""; }} />
      {active.length > 0 && <div className="mb-4 rounded-2xl border border-accent/40 bg-accent/10 p-4"><ul className="max-h-52 space-y-2.5 overflow-y-auto text-sm">{active.slice(0, 50).map((u) => <li key={u.id}><div className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate">{u.name}</span><span className={cx("text-xs", u.state === "fail" ? "text-bad" : "text-muted")}>{u.state === "fail" ? u.error : u.state === "wait" ? "대기" : `${Math.floor(u.ratio * 100)}%`}</span><button aria-label="취소" className="text-muted hover:text-white" onClick={() => { u.stop.abort(); setUps((o) => o.filter((x) => x.id !== u.id)); }}>✕</button></div>{u.state === "run" && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-accent transition-[width]" style={{ width: `${u.ratio * 100}%` }} /></div>}</li>)}</ul></div>}
      <div className={cx("overflow-hidden rounded-3xl border bg-white/[0.02] transition", drag ? "border-accent bg-accent/10" : "border-line")}>
        <div className="flex h-12 items-center gap-4 border-b border-line px-5 text-sm">{all.length > 0 && <input type="checkbox" aria-label="모두 고르기" checked={pick.length > 0 && pick.length === all.length} onChange={(e) => setPick(e.target.checked ? all : [])} className="h-4 w-4 accent-[#8b6cff]" />}{pick.length ? <><b>{pick.length}개</b><button className="text-bad" disabled={busy === "del"} onClick={() => void del(pick)}>지우기</button></> : <span className="text-muted">{all.length}개</span>}</div>
        {!d.data ? <div className="p-6"><Loading /></div> : all.length ? <ul className="divide-y divide-line text-sm">
          {folders.map((k) => <li key={k} className="flex items-center gap-4 px-5 transition hover:bg-white/[0.03]">{box(k)}<button onClick={() => go(k)} className="flex min-w-0 flex-1 items-center gap-3 py-3.5 text-left font-semibold"><FolderIcon /><span className="truncate">{k.slice(prefix.length, -1)}</span></button></li>)}
          {files.map((f) => <li key={f.key} className="flex items-center gap-4 px-5 transition hover:bg-white/[0.03]">{box(f.key)}<button onClick={() => setSee(f)} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left">{/* eslint-disable-next-line @next/next/no-img-element */}{f.thumb ? <img src={f.thumb} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-lg object-cover" /> : <span className="grid h-9 w-9 shrink-0 place-items-center"><FileIcon /></span>}<span className="min-w-0 flex-1 truncate">{f.key.slice(prefix.length)}</span><span className="w-20 text-right text-xs text-muted">{size(f.size)}</span><span className="hidden w-44 text-right text-xs text-muted sm:block">{dt(f.createdAt)}</span></button></li>)}
        </ul> : <button onClick={() => file.current?.click()} className="w-full py-20 text-center text-sm text-muted hover:text-white">파일이나 폴더를 끌어다 놓으세요.</button>}
        {(after.length > 0 || d.data?.next) && <div className="flex justify-center gap-3 border-t border-line p-3"><Button size="sm" variant="ghost" disabled={!after.length} onClick={() => setAfter(after.slice(0, -1))}>이전</Button><Button size="sm" variant="ghost" disabled={!d.data?.next} onClick={() => setAfter([...after, d.data!.next!])}>다음</Button></div>}
      </div>
      {see && <Detail f={see} bucket={bucket} onClose={() => setSee(null)} save={() => void save(see.key)} del={() => void del([see.key])} rename={async () => { const n = (await ask.prompt("새 이름", see.key, { ok: "바꾸기" }))?.trim(); if (n && n !== see.key) await run("rn", async () => { await act({ do: "rename", key: see.key, to: n }); setSee(null); await d.reload(); }, "바꿨어요."); }} />}
      {set && d.data && <Settings b={d.data.bucket} onClose={() => setSet(false)} save={async (p) => { await run("set", async () => { await act({ do: "set", ...p }); await d.reload(); }, "저장했어요."); }} drop={async () => { if ((await ask.prompt(`안의 파일까지 모두 지워져요. 저장소 이름을 적어 주세요: ${bucket}`, "", { ok: "지우기" })) === bucket) await run("drop", async () => { await act({ do: "drop" }); router.push("/storage"); }, "지웠어요."); }} />}
    </div>
  );
}
function Detail({ f, bucket, onClose, save, del, rename }: { f: F; bucket: string; onClose: () => void; save: () => void; del: () => void; rename: () => Promise<void> }) {
  const [sec, setSec] = useState("86400"), [link, setLink] = useState(""), { busy, run } = useAction();
  return <Modal open onClose={onClose} title={f.key.split("/").pop()!}><div className="space-y-5">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {f.thumb && <img src={f.thumb} alt="" className="mx-auto max-h-72 rounded-2xl object-contain" />}
    <div className="text-sm text-muted">{size(f.size)} · {f.type} · {dt(f.createdAt)}</div>
    {f.url && <div className="flex items-center gap-2 rounded-xl bg-black/40 px-3 py-2.5 font-mono text-xs"><span className="min-w-0 flex-1 truncate">{f.url}</span><Copy text={f.url} /></div>}
    <div className="flex gap-2"><Select aria-label="링크 기간" value={sec} onChange={(e) => { setSec(e.target.value); setLink(""); }}>{[["3600", "1시간 링크"], ["86400", "하루 링크"], ["604800", "7일 링크"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select><Button className="shrink-0" loading={busy === "ln"} onClick={() => void run("ln", async () => { const { url } = await api<{ url: string }>("/api/storage", { body: { do: "link", bucket, key: f.key, seconds: Number(sec) } }); setLink(url); await navigator.clipboard.writeText(url).then(() => toast.ok("링크를 복사했어요."), () => undefined); })}>공유</Button></div>
    {link && <div className="flex items-center gap-2 rounded-xl bg-black/40 px-3 py-2.5 font-mono text-xs"><span className="min-w-0 flex-1 truncate">{link}</span><Copy text={link} /></div>}
    <div className="flex gap-2"><Button className="flex-1" onClick={save}>받기</Button><Button variant="ghost" onClick={() => void rename()}>이름 바꾸기</Button><Button variant="ghost" onClick={del}>지우기</Button></div></div></Modal>;
}
function Settings({ b, onClose, save, drop }: { b: D["bucket"]; onClose: () => void; save: (p: Record<string, unknown>) => Promise<void>; drop: () => Promise<void> }) {
  const [o, setO] = useState(b.cors.flatMap((c) => c.origins).join("\n"));
  return <Modal open onClose={onClose} title={b.name}><div className="space-y-6"><Toggle checked={b.public} onChange={(v) => void (async () => { if (!v || await ask.confirm("안의 파일을 누구나 볼 수 있게 할까요?")) await save({ public: v }); })()} label="누구나 링크로 보기" />
    <Field label="자동 삭제"><Select aria-label="자동 삭제" value={String(b.expireDays ?? "")} onChange={(e) => void (async () => { const v = e.target.value; if (!v || await ask.confirm(`올린 지 ${v}일이 지난 파일을 지울까요? 이미 지난 파일도 지워져요.`)) await save({ expireDays: v ? Number(v) : null }); })()}>{[["", "안 함"], ["1", "1일 뒤"], ["7", "7일 뒤"], ["30", "30일 뒤"], ["90", "90일 뒤"], ["365", "1년 뒤"], ...(b.expireDays && ![1, 7, 30, 90, 365].includes(b.expireDays) ? [[String(b.expireDays), `${b.expireDays}일 뒤`]] : [])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
    <form onSubmit={(e) => { e.preventDefault(); void save({ origins: o.split(/\s+/).filter(Boolean) }); }}><Field label="웹사이트에서 쓰기 (CORS)"><textarea rows={3} value={o} onChange={(e) => setO(e.target.value)} placeholder="https://example.com" className="w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 font-mono text-xs outline-none focus:border-accent" /></Field><Button size="sm" className="mt-2">저장</Button></form>
    <button className="text-sm text-muted hover:text-bad" onClick={() => void drop()}>저장소 지우기</button></div></Modal>;
}
