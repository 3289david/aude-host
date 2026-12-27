"use client";
import { useRef, useState } from "react";
import { api, bytes, dt } from "@/lib/api";
import { Button, Card, Modal, Textarea, Loading, useApi, useAction, toast, ask, cx } from "@/components/ui";
import { EntryIcon, FolderIcon, RowButton, ActIcon } from "@/components/FileIcon";
import type { TabProps } from "../types";
import { displayName, hasFriendly, FriendlyEditor, SYSTEM } from "./FileEditors";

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
  const [q, setQ] = useState("");
  const [showSys, setShowSys] = useState(false);
  const plugRef = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();
  const upRef = useRef<HTMLInputElement>(null);
  const w = s.permissions["files.write"];
  const mc = s.category === "MINECRAFT";

  const act = (body: Record<string, unknown>, msg: string) => run(String(body.action), async () => { await api(`/api/servers/${s.id}/files/action`, { body }); setSel(new Set()); await list.reload(); }, msg);
  const go = (to: string) => { setDir(to); setSel(new Set()); };
  const open = async (f: F) => {
    if (!f.is_file) return go(join(dir, f.name));
    if (!TEXT.test(f.name)) return void download(f.name);
    if (f.size > 4_000_000) { toast.err("4MB 이상 파일은 받아서 고쳐 주세요."); return; }
    try { const r = await api<{ content: string }>(`/api/servers/${s.id}/files/content?file=${encodeURIComponent(join(dir, f.name))}`); setEdit({ path: join(dir, f.name), content: r.content }); } catch (e) { toast.err(e); }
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
  const sorted = [...(list.data ?? [])].sort((a, b) => Number(a.is_file) - Number(b.is_file) || a.name.localeCompare(b.name));
  const term = q.trim().toLowerCase();
  const hit = (f: F) => !term || f.name.toLowerCase().includes(term) || displayName(f.name, !f.is_file).title.toLowerCase().includes(term);
  // 맨 위 폴더의 서버가 쓰는 파일은 접어 둔다 (찾을 때는 다 보여 준다)
  const sys = dir === "/" && !term ? sorted.filter((f) => SYSTEM.test(f.name)) : [];
  const rows = sorted.filter((f) => hit(f) && !sys.includes(f)).concat(showSys ? sys : []);
  const plugDir = jarFolder(s);

  return (
    <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-xl font-extrabold">서버 파일</h2><p className="mt-1 text-sm text-muted">{mc ? "플러그인을 넣거나 설정을 바꿀 수 있어요." : "코드와 설정 파일을 올리고 고칠 수 있어요."}</p></div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="파일 찾기" className="w-full rounded-xl border border-line bg-black/20 px-3.5 py-2 text-sm outline-none focus:border-accent sm:w-56" />
    </div>
    {mc && w && (
      <div className="flex flex-wrap gap-2">
        <RowButton icon="upload" onClick={() => plugRef.current?.click()}>{plugDir === "/mods" ? "모드 넣기" : "플러그인 넣기"}</RowButton>
        <input ref={plugRef} type="file" accept=".jar" multiple hidden onChange={async (e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) await run("plug", async () => { await send(plugDir, f); await list.reload(); }, `${f.length}개를 ${plugDir.slice(1)} 폴더에 넣었어요. 서버를 다시 켜면 적용돼요.`); }} />
        <RowButton icon="edit" onClick={() => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main: "game" } }))}>게임 설정</RowButton>
        <RowButton icon="download" onClick={() => act({ action: "compress", root: "/", files: ["world"] }, "월드를 압축했어요. 목록에서 압축 파일을 받으세요.")}>월드 내려받기</RowButton>
      </div>
    )}
    <SftpStrip s={s} />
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
              <div key={f.name} className={cx("group flex items-center gap-3 px-2 py-2", sel.has(f.name) ? "bg-accent/10" : "hover:bg-white/[0.03]")}>
                {w && <input type="checkbox" className="accent-[#8b6bff]" checked={sel.has(f.name)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(f.name); else n.delete(f.name); setSel(n); }} aria-label={`${f.name} 고르기`} />}
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => void open(f)}>
                  <EntryIcon name={f.name} folder={!f.is_file} />
                  {(() => { const n = displayName(f.name, !f.is_file); return (
                    <span className="min-w-0"><span className="flex items-center gap-2"><span className="truncate font-semibold">{n.title}</span>{n.ext && <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-muted">{n.ext}</span>}</span>
                      <span className="block truncate text-xs text-muted">{n.hint || (f.is_file ? <span className="md:hidden">{bytes(f.size)}</span> : "폴더")}</span></span>
                  ); })()}
                </button>
                <span className="hidden w-20 text-right text-xs text-muted md:inline">{f.is_file ? bytes(f.size) : ""}</span>
                <span className="hidden w-36 text-right text-xs text-muted lg:inline">{dt(f.modified_at)}</span>
                <span className="flex shrink-0 justify-end gap-1.5">
                  {f.is_file && TEXT.test(f.name) && <span className="hidden sm:inline"><RowButton icon="edit" onClick={() => void open(f)}>{w ? "편집" : "보기"}</RowButton></span>}
                  {f.is_file && <RowButton icon="download" onClick={() => void download(f.name)}>받기</RowButton>}
                  {w && f.is_file && ARCHIVE.test(f.name) && <RowButton icon="unzip" onClick={() => act({ action: "decompress", root: dir, file: f.name }, "압축을 풀었어요.")}>풀기</RowButton>}
                  {w && <span className="hidden md:inline"><RowButton icon="rename" onClick={async () => { const to = await ask.prompt("새 이름 (폴더/이름 으로 옮길 수도 있어요)", f.name); if (to && to !== f.name) void act({ action: "rename", root: dir, from: f.name, to }, "바꿨어요."); }}>이름</RowButton></span>}
                  {w && <RowButton icon="trash" tone="bad" onClick={async () => { if (await ask.confirm(`${f.name} 을(를) 지울까요? 되돌릴 수 없어요.`)) void act({ action: "delete", root: dir, files: [f.name] }, "지웠어요."); }}>삭제</RowButton>}
                </span>
              </div>
            ))}
            {sys.length > 0 && (
              <button onClick={() => setShowSys((v) => !v)} className="flex w-full items-center gap-3 px-2 py-3 text-left text-sm text-muted hover:bg-white/[0.03]">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.06]"><ActIcon name={showSys ? "up" : "plus"} /></span>
                <span>서버가 쓰는 파일 {sys.length}개 <span className="text-white/40">· 그대로 두면 돼요</span></span>
                <span className="ml-auto text-xs">{showSys ? "접기" : "보기"}</span>
              </button>
            )}
            {rows.length === 0 && sys.length === 0 && <div className="p-10 text-center text-muted">{term ? "찾는 파일이 없어요." : `빈 폴더예요.${w ? " 파일을 끌어다 놓으면 올라가요." : ""}`}</div>}
          </div>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? displayName(edit.path.split("/").pop()!, false).title : ""}>
        {edit && <div className="space-y-3">
          {hasFriendly(edit.path) && (
            <div className="flex justify-end"><button onClick={() => setEdit({ ...edit, raw: !edit.raw })} className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-white">{edit.raw ? "쉬운 화면으로" : "파일 원문 보기"}</button></div>
          )}
          {hasFriendly(edit.path) && !edit.raw
            ? <FriendlyEditor serverId={s.id} path={edit.path} content={edit.content} canWrite={w}
                save={async (content, msg) => { await api(`/api/servers/${s.id}/files/content`, { method: "PUT", body: { file: edit.path, content } }); setEdit({ ...edit, content }); await list.reload(); toast.ok(msg ?? "저장했어요."); }} />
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

/** 파일 위: 내 컴퓨터 프로그램(SFTP)으로 연결하는 정보 한 줄 */
function SftpStrip({ s }: { s: TabProps["s"] }) {
  const d = useApi<{ host: string | null; port: number | null; username: string | null }>(`/api/servers/${s.id}/sftp`);
  if (!d.data?.host) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-white/[0.02] px-4 py-3 text-sm">
      <span className="font-semibold">SFTP</span>
      <span className="text-muted">주소 <b className="font-mono text-white">{d.data.host}</b></span>
      <span className="text-muted">포트 <b className="font-mono text-white">{d.data.port}</b></span>
      {d.data.username && <span className="min-w-0 truncate text-muted">아이디 <b className="font-mono text-white">{d.data.username}</b></span>}
      <button onClick={() => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main: "settings", sub: "sftp" } }))} className="ml-auto rounded-full border border-white/20 px-4 py-1.5 text-xs font-bold hover:border-white/50">비밀번호 · 연결 방법</button>
    </div>
  );
}
