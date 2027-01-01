"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, Loading, Toggle, Copy, Modal, useApi, useAction, ask, toast, cx } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";
import { FloatArt } from "@/components/Motion";
import { collect, dropped } from "./pack";

type Site = { id: string; hostname: string; spa: boolean; bucket: string };
type D = { bases: string[]; max: number; sites: Site[] };
type F = { key: string; size: number; createdAt: string; text: boolean };
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : n >= 1024 ? `${Math.round(n / 1024)}KB` : `${n}B`);
const act = <T,>(b: Record<string, unknown>) => api<T>("/api/web-sites", { method: "PATCH", body: b });

/** 무료 웹호스팅: 이름만 정하면 사이트가 열리고, 파일은 이 화면에서 올린다 */
export function WebSites() {
  const d = useApi<D>("/api/web-sites");
  if (!d.data) return <Loading error={d.error} />;
  const { bases, sites } = d.data;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl font-extrabold tracking-tight">웹호스팅</h1>
      {sites.length ? sites.map((s) => <SiteView key={s.id} s={s} reload={d.reload} />) : bases.length ? <Create bases={bases} reload={d.reload} /> : <p className="rounded-2xl border border-line p-5 text-sm text-muted">지금은 사이트를 만들 수 없어요. 고객지원에 알려 주세요.</p>}
    </div>
  );
}

function Create({ bases, reload }: { bases: string[]; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction(), [name, setName] = useState(""), [base, setBase] = useState(bases[0]!);
  return (
    <form className="rounded-3xl border border-line bg-white/[0.02] p-6 md:p-10" onSubmit={(e) => { e.preventDefault(); void run("new", async () => { await api("/api/web-sites", { body: { name, base } }); await reload(); }, "사이트를 만들었어요."); }}>
      <div className="flex items-center gap-5">
        <FloatArt src="/img/domains/server.webp" className="h-20 w-20 shrink-0 md:h-28 md:w-28" />
        <div><h2 className="text-2xl font-extrabold">무료로 내 사이트를 열어요</h2><p className="mt-1 text-muted">주소로 쓸 이름을 정해 주세요.</p></div>
      </div>
      <div className="mt-7 flex items-center rounded-2xl border-2 border-line bg-white/[0.03] px-5 focus-within:border-accent">
        <input autoFocus aria-label="사이트 이름" value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder="my-site" maxLength={32} autoCapitalize="none" autoComplete="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent py-4 text-xl font-bold outline-none placeholder:text-white/25" />
        <span className="shrink-0 text-xl font-bold text-muted">.{base}</span>
      </div>
      {bases.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {bases.map((b) => <button key={b} type="button" aria-pressed={base === b} onClick={() => setBase(b)} className={cx("rounded-full px-4 py-2 text-sm font-bold transition", base === b ? "bg-accent/25 text-white ring-1 ring-accent" : "border border-white/15 text-white/70 hover:border-white/40")}>.{b}</button>)}
        </div>
      )}
      <p className="mt-3 text-sm text-muted">영문, 숫자, -로 3자 이상 적어 주세요.</p>
      <button disabled={name.length < 3 || busy === "new"} className="mt-5 w-full rounded-full bg-white py-4 text-lg font-bold text-[#05060a] transition disabled:opacity-40">{busy === "new" ? "만드는 중…" : "사이트 만들기"}</button>
    </form>
  );
}

function SiteView({ s, reload }: { s: Site; reload: () => Promise<unknown> }) {
  const url = `https://${s.hostname}`, files = useApi<{ files: F[]; more: boolean }>(`/api/web-sites?id=${s.id}`), { busy, run } = useAction();
  const [drag, setDrag] = useState(false), [up, setUp] = useState<{ done: number; total: number } | null>(null), [edit, setEdit] = useState<{ key: string; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null);

  const add = async (get: () => Promise<{ path: string; f: File }[]>) => {
    if (up) return;
    try {
      const items = await collect(await get()), failed: string[] = [];
      let done = 0, why = ""; setUp({ done, total: items.length });
      for (let i = 0; i < items.length; i += 50) {
        const part = items.slice(i, i + 50), { urls } = await act<{ urls: string[] }>({ do: "upload", id: s.id, keys: part.map((x) => x.path) });
        let n = 0;
        // 종류는 파일 이름으로 정해지게 둔다 (컴퓨터마다 js · css 의 종류를 다르게 알려 준다)
        const work = async () => { for (let j = n++; j < part.length; j = n++) {
          try { const r = await fetch(urls[j]!, { method: "PUT", body: part[j]!.body, headers: { "content-type": "application/octet-stream" } }); if (!r.ok) throw new Error(/<Message>([^<]*)/.exec(await r.text())?.[1]); }
          catch (e) { failed.push(part[j]!.path); why = e instanceof TypeError ? "" : (e as Error).message; }
          setUp({ done: ++done, total: items.length });
        } };
        await Promise.all([work(), work(), work(), work()]);
      }
      if (failed.length) toast.err(new Error(`${failed.length}개를 올리지 못했어요. ${why || "다시 올려 주세요."}`)); else toast.ok("올렸어요. 사이트에 바로 보여요.");
    } catch (e) { toast.err(e); } finally { setUp(null); await files.reload(); }
  };
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { const l = [...(e.target.files ?? [])].map((f) => ({ f, path: f.webkitRelativePath || f.name })); e.target.value = ""; if (l.length) void add(async () => l); };
  const list = files.data?.files ?? [], noHome = !!files.data && !files.data.more && !list.some((f) => f.key === "index.html"), other = list.find((f) => /^[^/]+\.html?$/i.test(f.key));
  const open = (f: F) => run(`e${f.key}`, async () => setEdit({ key: f.key, text: (await api<{ text: string }>(`/api/web-sites?id=${s.id}&key=${encodeURIComponent(f.key)}`)).text }));

  return (
    <>
      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1 basis-60"><div className="text-sm text-muted">내 사이트 주소</div><div className="mt-1 flex items-center gap-2"><span className="min-w-0 truncate text-xl font-extrabold md:text-2xl">{s.hostname}</span><Copy text={url} /></div></div>
          <a href={url} target="_blank" rel="noopener noreferrer" className="rounded-full bg-white px-6 py-3 font-bold text-[#05060a] max-sm:w-full max-sm:text-center">사이트 열기</a>
        </div>
      </section>

      <section onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={(e) => { e.preventDefault(); setDrag(false); const l = dropped(e.dataTransfer.items); void add(() => l); }}
        className={cx("rounded-3xl border-2 border-dashed p-8 text-center transition", drag ? "border-accent bg-accent/10" : "border-white/15")}>
        {up ? (
          <div role="status"><p className="text-lg font-bold">올리는 중이에요 ({up.done}/{up.total})</p><div className="mx-auto mt-4 h-2 max-w-sm overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(up.done / up.total) * 100}%` }} /></div></div>
        ) : (<>
          <p className="text-lg font-bold">파일을 여기에 놓으세요</p>
          <p className="mt-1 text-sm text-muted">폴더나 zip 파일도 돼요.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2"><Button onClick={() => file.current?.click()}>파일 고르기</Button><Button variant="ghost" onClick={() => dir.current?.click()}>폴더 고르기</Button></div>
        </>)}
        <input ref={file} type="file" multiple aria-label="올릴 파일" className="hidden" onChange={pick} />
        <input ref={dir} type="file" multiple aria-label="올릴 폴더" className="hidden" {...({ webkitdirectory: "" } as object)} onChange={pick} />
      </section>

      {noHome && !up && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
          <span>첫 화면으로 쓸 index.html 파일이 없어요.</span>
          {other && <Button size="sm" loading={busy === "home"} onClick={() => run("home", async () => { await act({ do: "home", id: s.id, key: other.key }); await files.reload(); }, "첫 화면으로 정했어요.")}>{other.key} 파일을 첫 화면으로</Button>}
        </div>
      )}

      <section className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
        <h2 className="border-b border-line px-6 py-4 font-bold">올린 파일 <span className="font-normal text-muted">{list.length}{files.data?.more ? "+" : ""}</span></h2>
        {!files.data ? <div className="p-6"><Loading error={files.error} /></div> : !list.length ? <p className="py-10 text-center text-sm text-muted">아직 올린 파일이 없어요.</p> : (
          <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
            {list.map((f) => (
              <li key={f.key} className="flex items-center gap-3 px-6 py-3">
                <a href={`${url}/${f.key.split("/").map(encodeURIComponent).join("/")}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-mono text-sm hover:text-accent">{f.key}</a>
                <span className="shrink-0 text-xs tabular-nums text-muted">{size(f.size)}</span>
                {f.text && <Button size="sm" variant="ghost" loading={busy === `e${f.key}`} onClick={() => void open(f)}>고치기</Button>}
                <button aria-label={`${f.key} 지우기`} className="shrink-0 rounded-full px-2 py-1 text-sm text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`${f.key} 파일을 지울까요? 되돌릴 수 없어요.`)) await run("rm", async () => { await act({ do: "remove", id: s.id, keys: [f.key] }); await files.reload(); }, "지웠어요."); })()}>지우기</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Folds>
        <Fold title="React · Vue 사이트" sub="어느 주소로 들어와도 첫 화면을 열어요." actions={<Toggle label="" checked={s.spa} disabled={busy === "spa"} onChange={(on) => void run("spa", async () => { await act({ do: "spa", id: s.id, on }); await reload(); }, on ? "켰어요." : "껐어요.")} />} />
        <Fold title="사이트 닫기" sub="주소가 사라져요. 올린 파일은 저장소에 남아요." actions={<Button variant="ghost" loading={busy === "close"} onClick={() => void (async () => { if (await ask.confirm(`${s.hostname} 사이트를 닫을까요?`, { ok: "닫기", danger: true })) await run("close", async () => { await api("/api/web-sites", { method: "DELETE", body: { id: s.id } }); await reload(); }, "사이트를 닫았어요."); })()}>닫기</Button>} />
      </Folds>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.key ?? ""}>
        {edit && <form onSubmit={(e) => { e.preventDefault(); void run("save", async () => { await act({ do: "write", id: s.id, key: edit.key, text: edit.text }); setEdit(null); await files.reload(); }, "저장했어요. 사이트에 바로 보여요."); }}>
          <textarea aria-label="파일 내용" value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} spellCheck={false} className="h-[50vh] w-full resize-y rounded-2xl border border-line bg-black/40 p-4 font-mono text-[13px] leading-relaxed outline-none focus:border-accent" />
          <div className="mt-4 flex justify-end"><Button type="submit" loading={busy === "save"}>저장</Button></div>
        </form>}
      </Modal>
    </>
  );
}
