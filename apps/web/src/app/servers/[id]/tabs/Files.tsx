"use client";
import { useRef, useState } from "react";
import { api, bytes } from "@/lib/api";
import { Button, Card, Modal, Textarea, Loading, useApi, useAction, toast, ask, cx } from "@/components/ui";
import { EntryIcon, FolderIcon, RowButton, ActIcon } from "@/components/FileIcon";
import type { TabProps } from "../types";
import { displayName, hasFriendly, FriendlyEditor } from "./FileEditors";

type F = { name: string; is_file: boolean; size: number; modified_at: string; mimetype: string };
const join = (dir: string, name: string) => (dir === "/" ? `/${name}` : `${dir}/${name}`);
const ARCHIVE = /\.(zip|tar|tar\.gz|tgz|gz|rar|7z)$/i;
const TEXT = /\.(ya?ml|json5?|properties|toml|ini|conf|cfg|txt|md|log|js|mjs|cjs|ts|tsx|py|sh|html?|css|env|java|kt|sql|xml)$|^(\.env.*|Dockerfile|eula\.txt)$/i;
const MOD_LOADERS = ["fabric", "forge", "neoforge", "quilt"];

/** 마크 서버에서 맨 위에 .jar 를 올리면 plugins (모드 로더면 mods) 폴더로 보낸다 */
export function jarFolder(s: TabProps["s"]) {
  const loader = (s.mcLoader ?? s.egg?.variant ?? "").toLowerCase();
  return MOD_LOADERS.includes(loader) ? "/mods" : "/plugins";
}

export function Files({ s }: TabProps) {
  const [dir, setDir] = useState("/");
  const list = useApi<F[]>(`/api/servers/${s.id}/files?dir=${encodeURIComponent(dir)}`, [dir]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<{ path: string; content: string; raw?: boolean } | null>(null);
  const [drag, setDrag] = useState(false);
  const { busy, run } = useAction();
  const stale = useRef(false);
  const upRef = useRef<HTMLInputElement>(null);
  const w = s.permissions["files.write"];
  const mc = s.category === "MINECRAFT";

  const act = (body: Record<string, unknown>, msg: string) => run(String(body.action), async () => { await api(`/api/servers/${s.id}/files/action`, { body }); setSel(new Set()); await list.reload(); }, msg);
  const go = (to: string) => { setDir(to); setSel(new Set()); };
  const open = async (f: F) => {
    if (!f.is_file) return go(join(dir, f.name));
    if (!TEXT.test(f.name)) return void download(f.name);
    if (f.size > 4_000_000) { toast.err("4MB 이상 파일은 받아서 고쳐 주세요."); return; }
    try { const r = await api<{ content: string }>(`/api/servers/${s.id}/files/content?file=${encodeURIComponent(join(dir, f.name))}`); stale.current = false; setEdit({ path: join(dir, f.name), content: r.content }); } catch (e) { toast.err(e); }
  };
  /** 쉬운 화면 ↔ 원문. 목록을 고쳤으면 파일을 다시 읽는다 (옛 내용으로 덮어쓰지 않게) */
  const flip = async () => {
    if (!edit) return;
    let content = edit.content;
    if (stale.current) {
      try { content = (await api<{ content: string }>(`/api/servers/${s.id}/files/content?file=${encodeURIComponent(edit.path)}`)).content; stale.current = false; } catch (e) { toast.err(e); return; }
    }
    setEdit({ ...edit, content, raw: !edit.raw });
  };
  const download = async (name: string) => { try { const r = await api<{ url: string }>(`/api/servers/${s.id}/files/download?file=${encodeURIComponent(join(dir, name))}`); window.open(r.url, "_blank"); } catch (e) { toast.err(e); } };
  const send = async (to: string, files: File[]) => {
    const u = await api<{ url: string }>(`/api/servers/${s.id}/files/upload?dir=${encodeURIComponent(to)}`);
    const form = new FormData();
    for (const f of files) form.append("files", f);
    const res = await fetch(u.url, { method: "POST", body: form });
    if (!res.ok) throw new Error(`올리지 못했어요 (${res.status})`);
  };
  const upload = async (picked: FileList | File[] | null) => {
    const files = picked ? Array.from(picked) : [];
    if (!files.length) return;
    await run("upload", async () => {
      // 맨 위 폴더에 올린 마크 .jar 는 플러그인 · 모드 폴더로
      const jars = mc && dir === "/" ? files.filter((f) => /\.jar$/i.test(f.name) && !/server|paper|purpur|spigot|forge|fabric/i.test(f.name)) : [];
      const rest = files.filter((f) => !jars.includes(f));
      if (jars.length) await send(jarFolder(s), jars);
      if (rest.length) await send(dir, rest);
      await list.reload();
      toast.ok(jars.length ? `${jars.length}개를 ${jarFolder(s).slice(1)} 폴더에 넣었어요. 서버를 다시 켜면 적용돼요.` : `${files.length}개 파일을 올렸어요.`);
    });
  };
  const crumbs = dir.split("/").filter(Boolean);
  const selArr = [...sel];
  const rows = [...(list.data ?? [])].sort((a, b) => Number(a.is_file) - Number(b.is_file) || a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
    <Card title={
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <button onClick={() => go("/")} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold hover:bg-white/[0.06]"><FolderIcon size={18} />내 서버</button>
        {crumbs.map((c, i) => <span key={i} className="inline-flex items-center gap-1"><span className="text-muted">/</span><button className="rounded-lg px-2 py-1 font-semibold hover:bg-white/[0.06]" onClick={() => go("/" + crumbs.slice(0, i + 1).join("/"))}>{c}</button></span>)}
      </div>
    } actions={w && <div className="flex flex-wrap gap-2">
      <RowButton icon="folderPlus" onClick={async () => { const n = await ask.prompt("새 폴더 이름"); if (n) void act({ action: "mkdir", root: dir, name: n }, "폴더를 만들었어요."); }}>새 폴더</RowButton>
      <RowButton icon="plus" onClick={async () => { const n = await ask.prompt("새 파일 이름 (예: config.yml)"); if (n) setEdit({ path: join(dir, n), content: "" }); }}>새 파일</RowButton>
      <RowButton icon="link" onClick={async () => { const url = await ask.prompt("받아 올 https 주소"); if (url) void act({ action: "pull", url, directory: dir }, "받아 오는 중이에요."); }}>주소로 받기</RowButton>
      <RowButton icon="upload" tone="accent" disabled={busy === "upload"} onClick={() => upRef.current?.click()}>{busy === "upload" ? "올리는 중…" : "올리기"}</RowButton>
      <input ref={upRef} type="file" multiple hidden onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
    </div>}>
      {w && selArr.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-accent/30 bg-accent/10 p-2 pl-4 text-sm">
          <span className="font-semibold">{selArr.length}개 골랐어요</span>
          <span className="flex-1" />
          <RowButton icon="zip" onClick={() => act({ action: "compress", root: dir, files: selArr }, "압축했어요.")}>압축</RowButton>
          {selArr.length === 1 && <RowButton icon="copy" onClick={() => act({ action: "copy", location: join(dir, selArr[0]!) }, "복사했어요.")}>복사</RowButton>}
          <RowButton icon="trash" tone="bad" onClick={async () => { if (await ask.confirm(`${selArr.length}개를 지울까요? 되돌릴 수 없어요.`)) void act({ action: "delete", root: dir, files: selArr }, "지웠어요."); }}>삭제</RowButton>
          <RowButton icon="x" onClick={() => setSel(new Set())}>선택 풀기</RowButton>
        </div>
      )}
      <div
        onDragOver={(e) => { if (!w) return; e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { if (!w) return; e.preventDefault(); setDrag(false); void upload(e.dataTransfer.files); }}
        className={cx("relative rounded-2xl transition", drag && "ring-2 ring-accent ring-offset-4 ring-offset-bg")}>
        {drag && <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl bg-accent/15 text-lg font-bold backdrop-blur-sm">여기에 놓으면 올라가요{mc && dir === "/" ? " (.jar 는 " + jarFolder(s).slice(1) + " 폴더로)" : ""}</div>}
        {!list.data ? <Loading error={list.error} /> : (
          <div className="divide-y divide-line/60 text-sm">
            {dir !== "/" && (
              <button className="flex w-full items-center gap-3 px-2 py-2.5 text-left text-muted hover:bg-white/[0.03]" onClick={() => go(dir.split("/").slice(0, -1).join("/") || "/")}>
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.06]"><ActIcon name="up" /></span>위 폴더로
              </button>
            )}
            {rows.map((f) => (
              <div key={f.name} className={cx("group flex items-center gap-3 px-1 py-2.5 sm:px-2", sel.has(f.name) ? "bg-accent/10" : "hover:bg-white/[0.03]")}>
                {w && <input type="checkbox" className="accent-[#8b6bff]" checked={sel.has(f.name)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(f.name); else n.delete(f.name); setSel(n); }} aria-label={`${f.name} 고르기`} />}
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => void open(f)}>
                  <EntryIcon name={f.name} folder={!f.is_file} size={36} dir={dir} />
                  {(() => { const k = displayName(f.name, !f.is_file, dir); /* 마크가 아니면 설명서에 나오는 진짜 파일 이름을 앞에 */ const n = mc || !f.is_file ? k : { title: f.name, ext: "", hint: k.ext || k.title === f.name ? k.hint : k.title }; return (
                    <span className="min-w-0"><span className="flex items-center gap-2"><span className="truncate font-semibold">{n.title}</span>{n.ext && <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-muted">{n.ext}</span>}</span>
                      <span className="block truncate text-xs text-muted">{n.hint}{f.is_file === true && <span className="md:hidden"> · {bytes(f.size)}</span>}</span></span>
                  ); })()}
                </button>
                <span className="hidden w-20 text-right text-xs text-muted md:inline">{f.is_file ? bytes(f.size) : ""}</span>
                <span className="hidden whitespace-nowrap px-2 text-right text-xs text-muted lg:inline">{new Date(f.modified_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                <span className="flex shrink-0 justify-end gap-1.5">
                  {f.is_file && TEXT.test(f.name) && <span className="hidden sm:inline"><RowButton compact icon="edit" onClick={() => void open(f)}>{w ? "편집" : "보기"}</RowButton></span>}
                  {f.is_file && <RowButton compact icon="download" onClick={() => void download(f.name)}>받기</RowButton>}
                  {w && f.is_file && ARCHIVE.test(f.name) && <RowButton compact icon="unzip" onClick={() => act({ action: "decompress", root: dir, file: f.name }, "압축을 풀었어요.")}>풀기</RowButton>}
                  {w && <span className="hidden md:inline"><RowButton compact icon="rename" onClick={async () => { const to = await ask.prompt("새 이름 (폴더/이름 으로 옮길 수도 있어요)", f.name); if (to && to !== f.name) void act({ action: "rename", root: dir, from: f.name, to }, "바꿨어요."); }}>이름</RowButton></span>}
                  {w && <RowButton compact icon="trash" tone="bad" onClick={async () => { if (await ask.confirm(`${f.name} 을(를) 지울까요? 되돌릴 수 없어요.`)) void act({ action: "delete", root: dir, files: [f.name] }, "지웠어요."); }}>삭제</RowButton>}
                </span>
              </div>
            ))}
            {rows.length === 0 && <div className="p-10 text-center text-muted">빈 폴더예요.{w ? " 파일을 끌어다 놓으면 올라가요." : ""}</div>}
          </div>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? (mc ? displayName(edit.path.split("/").pop()!, false).title : edit.path.split("/").pop()!) : ""}>
        {edit && <div className="space-y-3">
          {(mc && hasFriendly(edit.path)) && (
            <div className="flex justify-end"><button onClick={() => void flip()} className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-white">{edit.raw ? "쉬운 화면으로" : "파일 원문 보기"}</button></div>
          )}
          {(mc && hasFriendly(edit.path)) && !edit.raw
            ? <FriendlyEditor serverId={s.id} path={edit.path} content={edit.content} canWrite={w} canPlayers={s.permissions.players}
                changed={() => { stale.current = true; void list.reload(); }}
                save={async (content, msg) => {
                  try { await api(`/api/servers/${s.id}/files/content`, { method: "PUT", body: { file: edit.path, content } }); } catch (e) { toast.err(e); return false; }
                  setEdit((x) => (x ? { ...x, content } : x)); void list.reload(); toast.ok(msg ?? "저장했어요."); return true;
                }} />
            : <>
              <Textarea rows={22} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} readOnly={!w} spellCheck={false} />
              {w && <Button loading={busy === "save"} onClick={() => run("save", async () => { await api(`/api/servers/${s.id}/files/content`, { method: "PUT", body: { file: edit.path, content: edit.content } }); await list.reload(); setEdit(null); }, "저장했어요.")}>저장</Button>}
            </>}
        </div>}
      </Modal>
    </Card>
    </div>
  );
}
