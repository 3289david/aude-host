"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/copy";
import { api, dt } from "@/lib/api";
import { Badge, Button, Input, Loading, Modal, Select, Copy, useApi, useAction, ask, toast, cx } from "@/components/ui";
import { BucketIcon, tabCls, Uri } from "../../Head";
import { size } from "../../size";
import { Connect, Facts, Permissions, Properties } from "./Tabs";
import { upload } from "./upload";

type F = { key: string; size: number; type: string; etag: string; createdAt: string; url?: string; thumb?: string };
type D = { bucket: { name: string; public: boolean }; endpoint: string; folders: string[]; files: F[]; next: string | null };
type Up = { id: number; name: string; ratio: number; state: "wait" | "run" | "done" | "fail"; error?: string; stop: AbortController };
const TABS = [["objects", "객체"], ["properties", "속성"], ["permissions", "권한"], ["connect", "연결"]] as const;
const FolderIcon = () => <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-accent" fill="currentColor" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6a2 2 0 0 1 1.4.6L12 6h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" /></svg>;
const FileIcon = () => <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-white/40" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 3h8l5 5v13H6z" /><path d="M14 3v5h5" /></svg>;
/** 파일 이름 끝의 종류 (없으면 -) */
const ext = (k: string) => /\.([A-Za-z0-9]{1,8})$/.exec(k)?.[1]?.toLowerCase() ?? "-";
const hidden = "hidden px-4 sm:table-cell";
let seq = 0;

export function Files({ bucket }: { bucket: string }) {
  const want = useSearchParams().get("tab"), tab = TABS.find(([k]) => k === want)?.[0] ?? "objects";
  const [prefix, setPrefix] = useState(""), [find, setFind] = useState(""), [typed, setTyped] = useState(""), [after, setAfter] = useState<string[]>([]), [pick, setPick] = useState<string[]>([]), [drag, setDrag] = useState(false), [ups, setUps] = useState<Up[]>([]), [see, setSee] = useState<F | null>(null), [win, setWin] = useState(false);
  const q = new URLSearchParams({ bucket, prefix: prefix + find, ...(after.length ? { after: after[after.length - 1]! } : {}) }), d = useApi<D>(`/api/storage?${q}`), { busy, run } = useAction(), file = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null);
  const reload = useRef(d.reload); reload.current = d.reload;
  useEffect(() => { setPick([]); }, [prefix, find, after]);
  // 다 치고 나서 찾는다
  useEffect(() => { const t = setTimeout(() => { setFind(typed.trim()); setAfter([]); }, 300); return () => clearTimeout(t); }, [typed]);
  // 공개 여부는 권한 탭에서 바뀔 수 있다
  useEffect(() => { void reload.current(); }, [tab]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (ups.some((u) => u.state === "run" || u.state === "wait")) e.preventDefault(); }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [ups]);
  const go = (p: string) => { setPrefix(p); setTyped(""); setFind(""); setAfter([]); }, act = (b: Record<string, unknown>) => api("/api/storage", { body: { bucket, ...b } });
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
  const save = (key: string) => run("dl", async () => { const { url } = await api<{ url: string }>("/api/storage", { body: { do: "link", bucket, key, seconds: 300, download: true } }); window.location.href = url; });
  const copy = async (text: string) => { if (await copyText(text)) toast.ok("복사했어요."); else toast.err("복사하지 못했어요."); };
  const folder = async () => { const n = (await ask.prompt("폴더 이름", "", { ok: "만들기" }))?.trim().replace(/^\/+|\/+$/g, ""); if (n) await run("fd", async () => { await act({ do: "folder", key: `${prefix}${n}/` }); await d.reload(); }, "만들었어요."); };
  const rename = async (f: F) => { const n = (await ask.prompt("새 이름", f.key, { ok: "바꾸기" }))?.trim(); if (n && n !== f.key) await run("rn", async () => { await act({ do: "rename", key: f.key, to: n }); setSee(null); await d.reload(); }, "바꿨어요."); };
  if (!d.data && d.error) return <Loading error={d.error} />;
  const crumbs = prefix.split("/").filter(Boolean), files = (d.data?.files ?? []).filter((f) => f.key !== prefix), folders = d.data?.folders ?? [], all = [...folders, ...files.map((f) => f.key)], active = ups.filter((u) => u.state !== "done"), one = pick.length === 1 ? pick[0]! : null, isFile = !!one && !one.endsWith("/");
  const check = (k: string) => <input type="checkbox" aria-label={`${k.slice(prefix.length)} 고르기`} checked={pick.includes(k)} onChange={(e) => setPick(e.target.checked ? [...pick, k] : pick.filter((x) => x !== k))} />;
  const tool = "rounded-full border border-line px-4 py-2 text-sm font-semibold transition enabled:hover:border-white/40 disabled:opacity-35";
  return (
    <div className="mx-auto max-w-6xl">
      <nav aria-label="위치" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted"><Link href="/storage" className="hover:text-white">S3 Storage</Link><span>›</span><Link href="/storage" className="hover:text-white">버킷</Link><span>›</span><span className="text-white">{bucket}</span></nav>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3"><h1 className="flex min-w-0 items-center gap-3 text-2xl font-extrabold tracking-tight md:text-3xl"><BucketIcon className="h-7 w-7 shrink-0 text-accent" /><span className="break-all">{bucket}</span></h1>{d.data && <Badge tone={d.data.bucket.public ? "warn" : "muted"}>{d.data.bucket.public ? "공개" : "비공개"}</Badge>}<span className="sm:ml-auto"><Uri text={`s3://${bucket}`} /></span></div>
      <nav aria-label="버킷 메뉴" className="no-bar mb-6 mt-4 flex gap-6 overflow-x-auto border-b border-line">{TABS.map(([k, l]) => <Link key={k} href={k === "objects" ? `/storage/b/${bucket}` : `/storage/b/${bucket}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={tabCls(tab === k)}>{l}</Link>)}</nav>
      {tab === "properties" && <Properties bucket={bucket} />}
      {tab === "permissions" && <Permissions bucket={bucket} />}
      {tab === "connect" && d.data && <Connect bucket={bucket} endpoint={d.data.endpoint} />}

      {active.length > 0 && <div className="mb-4 mt-4 rounded-2xl border border-accent/40 bg-accent/10 p-4"><ul className="max-h-52 space-y-2.5 overflow-y-auto text-sm">{active.slice(0, 50).map((u) => <li key={u.id}><div className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate">{u.name}</span><span className={cx("text-xs", u.state === "fail" ? "text-bad" : "text-muted")}>{u.state === "fail" ? u.error : u.state === "wait" ? "대기" : `${Math.floor(u.ratio * 100)}%`}</span><button aria-label="취소" className="text-muted hover:text-white" onClick={() => { u.stop.abort(); setUps((o) => o.filter((x) => x.id !== u.id)); }}>✕</button></div>{u.state === "run" && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-accent transition-[width]" style={{ width: `${u.ratio * 100}%` }} /></div>}</li>)}</ul></div>}
      <input ref={file} type="file" multiple className="hidden" onChange={(e) => { void add([...(e.target.files ?? [])].map((f) => ({ f, path: f.name }))); e.target.value = ""; }} />
      <input ref={dir} type="file" multiple className="hidden" {...({ webkitdirectory: "" } as object)} onChange={(e) => { void add([...(e.target.files ?? [])].map((f) => ({ f, path: f.webkitRelativePath || f.name }))); e.target.value = ""; }} />

      {tab === "objects" && (
        <section className={cx("overflow-hidden rounded-2xl border transition", drag ? "border-accent bg-accent/10" : "border-line bg-white/[0.02]")} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={(e) => { e.preventDefault(); setDrag(false); void drop(e.dataTransfer.items); }}>
          <div className="space-y-4 border-b border-line p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-bold">객체 <span className="font-normal text-muted">({pick.length ? `${pick.length}/` : ""}{all.length}{d.data?.next ? "+" : ""})</span></h2>
              {pick.length ? <>
                {one && <button className={tool} onClick={() => void copy(`s3://${bucket}/${one}`)}>S3 URI 복사</button>}
                {isFile && <button className={tool} disabled={busy === "dl"} onClick={() => void save(one!)}>받기</button>}
                <button className={tool} disabled={busy === "del"} onClick={() => void del(pick)}>지우기</button>
              </> : <><button className={tool} onClick={() => void folder()}>폴더 만들기</button><Button onClick={() => setWin(true)}>올리기</Button></>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <Input type="search" aria-label="객체 찾기" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="이름의 앞부분으로 찾기" className="sm:!w-72" />
              {crumbs.length > 0 && <nav aria-label="폴더" className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-[13px]"><button onClick={() => go("")} className="text-[#c4b5fd] hover:text-white">{bucket}</button>{crumbs.map((c, i) => <span key={i} className="flex items-center gap-1.5"><span className="text-white/30">/</span>{i < crumbs.length - 1 ? <button onClick={() => go(`${crumbs.slice(0, i + 1).join("/")}/`)} className="text-[#c4b5fd] hover:text-white">{c}</button> : <span>{c}</span>}</span>)}</nav>}
            </div>
          </div>
          {!d.data ? <div className="p-6"><Loading /></div> : all.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-white/[0.03] text-xs text-muted"><tr><th scope="col" className="w-10 py-3 pl-5"><input type="checkbox" aria-label="모두 고르기" checked={pick.length > 0 && pick.length === all.length} onChange={(e) => setPick(e.target.checked ? all : [])} /></th><th scope="col" className="px-4 py-3 font-medium">이름</th><th scope="col" className={cx(hidden, "font-medium")}>형식</th><th scope="col" className={cx(hidden, "font-medium")}>마지막 수정</th><th scope="col" className="py-3 pl-4 pr-5 text-right font-medium">크기</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {folders.map((k) => <tr key={k} className={cx("transition", pick.includes(k) ? "bg-accent/10" : "hover:bg-white/[0.04]")}><td className="pl-5">{check(k)}</td><td className="px-4 py-3"><button onClick={() => go(k)} className="flex items-center gap-3 text-left font-semibold text-[#c4b5fd] hover:text-white"><FolderIcon /><span className="break-all">{k.slice(prefix.length)}</span></button></td><td className={cx(hidden, "text-muted")}>폴더</td><td className={cx(hidden, "text-muted")}>-</td><td className="pl-4 pr-5 text-right text-muted">-</td></tr>)}
                  {files.map((f) => <tr key={f.key} className={cx("transition", pick.includes(f.key) ? "bg-accent/10" : "hover:bg-white/[0.04]")}><td className="pl-5">{check(f.key)}</td><td className="px-4 py-3"><button onClick={() => setSee(f)} className="flex items-center gap-3 text-left text-[#c4b5fd] hover:text-white"><FileIcon /><span className="break-all">{f.key.slice(prefix.length)}</span></button></td><td className={cx(hidden, "text-muted")}>{ext(f.key)}</td><td className={cx(hidden, "whitespace-nowrap text-muted")}>{dt(f.createdAt)}</td><td className="whitespace-nowrap pl-4 pr-5 text-right tabular-nums">{size(f.size)}</td></tr>)}
                </tbody>
              </table>
            </div>
          ) : find ? <p className="py-20 text-center text-sm text-muted">찾는 객체가 없어요.</p> : <button onClick={() => file.current?.click()} className="w-full py-20 text-center text-sm text-muted hover:text-white">파일이나 폴더를 끌어다 놓으세요.</button>}
          {(after.length > 0 || d.data?.next) && <div className="flex items-center justify-end gap-3 border-t border-line p-3 text-sm"><Button size="sm" variant="ghost" disabled={!after.length} onClick={() => setAfter(after.slice(0, -1))}>이전</Button><span className="tabular-nums text-muted">{after.length + 1}</span><Button size="sm" variant="ghost" disabled={!d.data?.next} onClick={() => setAfter([...after, d.data!.next!])}>다음</Button></div>}
        </section>
      )}
      <Modal open={win} onClose={() => setWin(false)} title="올리기">
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); setWin(false); void drop(e.dataTransfer.items); }} className={cx("rounded-2xl border-2 border-dashed px-6 py-14 text-center transition", drag ? "border-accent bg-accent/10" : "border-white/20")}>
          <p className="text-muted">파일이나 폴더를 여기에 놓으세요.</p><div className="mt-5 flex justify-center gap-2"><Button onClick={() => { setWin(false); file.current?.click(); }}>파일 고르기</Button><Button variant="ghost" onClick={() => { setWin(false); dir.current?.click(); }}>폴더 고르기</Button></div>
        </div>
      </Modal>
      {see && <Detail f={see} bucket={bucket} onClose={() => setSee(null)} save={() => void save(see.key)} del={() => void del([see.key])} rename={() => void rename(see)} />}
    </div>
  );
}
/** 객체 하나: 개요 · 공유 */
function Detail({ f, bucket, onClose, save, del, rename }: { f: F; bucket: string; onClose: () => void; save: () => void; del: () => void; rename: () => void }) {
  const [sec, setSec] = useState("86400"), [link, setLink] = useState(""), { busy, run } = useAction();
  const share = () => run("ln", async () => { const { url } = await api<{ url: string }>("/api/storage", { body: { do: "link", bucket, key: f.key, seconds: Number(sec) } }); setLink(url); if (await copyText(url)) toast.ok("링크를 복사했어요."); });
  return (
    <Modal open onClose={onClose} title={f.key.split("/").pop()!}>
      <div className="space-y-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {f.thumb && <img src={f.thumb} alt="" className="mx-auto max-h-64 rounded-xl object-contain" />}
        <div className="flex flex-wrap gap-2"><Button onClick={save}>받기</Button><Button variant="ghost" onClick={rename}>이름 바꾸기</Button><Button variant="ghost" onClick={del}>지우기</Button></div>
        <Facts items={[["S3 URI", `s3://${bucket}/${f.key}`, true], ["키", f.key, true], ...(f.url ? [["객체 URL", f.url, true] as [string, string, boolean]] : []), ["엔터티 태그 (ETag)", f.etag, true], ["크기", `${size(f.size)} (${f.size.toLocaleString()}바이트)`], ["형식", f.type], ["마지막 수정", dt(f.createdAt)]]} />
        <div className="border-t border-line pt-5">
          <h3 className="mb-3 font-bold">미리 서명된 URL로 공유</h3>
          <div className="flex gap-2"><Select aria-label="링크 기간" value={sec} onChange={(e) => { setSec(e.target.value); setLink(""); }}>{[["3600", "1시간"], ["86400", "하루"], ["604800", "7일"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select><Button className="shrink-0" loading={busy === "ln"} onClick={() => void share()}>URL 만들기</Button></div>
          {link && <div className="mt-3 flex items-center gap-3 rounded-xl bg-black/40 px-4 py-3 font-mono text-xs"><span className="min-w-0 flex-1 truncate">{link}</span><Copy text={link} /></div>}
        </div>
      </div>
    </Modal>
  );
}
