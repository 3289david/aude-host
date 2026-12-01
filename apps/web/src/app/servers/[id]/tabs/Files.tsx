"use client";
import { useRef, useState } from "react";
import { api, bytes, dt } from "@/lib/api";
import { Button, Card, Input, Modal, Textarea, Loading, useApi, useAction, toast, ask } from "@/components/ui";
import type { TabProps } from "../types";

type F = { name: string; is_file: boolean; size: number; modified_at: string; mimetype: string };
const join = (dir: string, name: string) => (dir === "/" ? `/${name}` : `${dir}/${name}`);
const ARCHIVE = /\.(zip|tar|tar\.gz|tgz|gz|rar|7z)$/i;

export function Files({ s }: TabProps) {
  const [dir, setDir] = useState("/");
  const list = useApi<F[]>(`/api/servers/${s.id}/files?dir=${encodeURIComponent(dir)}`, [dir]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<{ path: string; content: string } | null>(null);
  const { busy, run } = useAction();
  const upRef = useRef<HTMLInputElement>(null);
  const w = s.permissions["files.write"];

  const act = (body: Record<string, unknown>, msg: string) => run(String(body.action), async () => { await api(`/api/servers/${s.id}/files/action`, { body }); setSel(new Set()); await list.reload(); }, msg);
  const open = async (f: F) => {
    if (!f.is_file) { setDir(join(dir, f.name)); setSel(new Set()); return; }
    if (f.size > 4_000_000) { toast.err("4MB 이상 파일은 다운로드해서 편집하세요."); return; }
    try { const r = await api<{ content: string }>(`/api/servers/${s.id}/files/content?file=${encodeURIComponent(join(dir, f.name))}`); setEdit({ path: join(dir, f.name), content: r.content }); } catch (e) { toast.err(e); }
  };
  const download = async (name: string) => { try { const r = await api<{ url: string }>(`/api/servers/${s.id}/files/download?file=${encodeURIComponent(join(dir, name))}`); window.open(r.url, "_blank"); } catch (e) { toast.err(e); } };
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    await run("upload", async () => {
      const u = await api<{ url: string; kind: string }>(`/api/servers/${s.id}/files/upload?dir=${encodeURIComponent(dir)}`);
      const form = new FormData();
      for (const f of Array.from(files)) form.append("files", f);
      const res = await fetch(u.url, { method: "POST", body: form });
      if (!res.ok) throw new Error(`업로드 실패 (${res.status})`);
      await list.reload();
    }, `${files.length}개 파일을 올렸습니다.`);
  };
  const crumbs = dir.split("/").filter(Boolean);
  const selArr = [...sel];

  return (
    <Card title={
      <div className="flex flex-wrap items-center gap-1 font-mono text-xs">
        <button onClick={() => setDir("/")} className="text-brand2">/home/container</button>
        {crumbs.map((c, i) => <span key={i}>/<button className="text-brand2" onClick={() => setDir("/" + crumbs.slice(0, i + 1).join("/"))}>{c}</button></span>)}
      </div>
    } actions={w && <>
      <Button size="sm" variant="ghost" onClick={async () => { const n = await ask.prompt("새 폴더 이름"); if (n) void act({ action: "mkdir", root: dir, name: n }, "폴더를 만들었습니다."); }}>새 폴더</Button>
      <Button size="sm" variant="ghost" onClick={async () => { const n = await ask.prompt("새 파일 이름"); if (n) setEdit({ path: join(dir, n), content: "" }); }}>새 파일</Button>
      <Button size="sm" variant="ghost" onClick={async () => { const url = await ask.prompt("내려받을 https 주소"); if (url) void act({ action: "pull", url, directory: dir }, "다운로드를 시작했습니다."); }}>URL로 받기</Button>
      <Button size="sm" loading={busy === "upload"} onClick={() => upRef.current?.click()}>업로드</Button>
      <input ref={upRef} type="file" multiple hidden onChange={(e) => void upload(e.target.files)} />
    </>}>
      {w && selArr.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-panel2 p-2 text-sm">
          <span className="text-muted">{selArr.length}개 선택</span>
          <Button size="sm" variant="subtle" onClick={() => act({ action: "compress", root: dir, files: selArr }, "압축했습니다.")}>압축</Button>
          {selArr.length === 1 && <Button size="sm" variant="subtle" onClick={() => act({ action: "copy", location: join(dir, selArr[0]!) }, "복사했습니다.")}>복사</Button>}
          {selArr.length === 1 && <Button size="sm" variant="subtle" onClick={async () => { const to = await ask.prompt("새 이름 (경로 포함 가능)", selArr[0]); if (to) void act({ action: "rename", root: dir, from: selArr[0], to }, "이름을 바꿨습니다."); }}>이름 변경/이동</Button>}
          <Button size="sm" variant="danger" onClick={async () => { if (await ask.confirm(`${selArr.length}개 항목을 삭제할까요?`)) void act({ action: "delete", root: dir, files: selArr }, "삭제했습니다."); }}>삭제</Button>
        </div>
      )}
      {!list.data ? <Loading error={list.error} /> : (
        <div className="divide-y divide-line/60 text-sm">
          {dir !== "/" && <button className="block w-full px-2 py-2 text-left text-muted hover:bg-panel2" onClick={() => setDir(dir.split("/").slice(0, -1).join("/") || "/")}>.. 상위 폴더</button>}
          {list.data.map((f) => (
            <div key={f.name} className="flex items-center gap-3 px-2 py-1.5 hover:bg-panel2">
              {w && <input type="checkbox" checked={sel.has(f.name)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(f.name); else n.delete(f.name); setSel(n); }} />}
              <button className="flex-1 truncate text-left" onClick={() => void open(f)}>{f.is_file ? "" : "[폴더] "}{f.name}</button>
              <span className="w-20 text-right text-xs text-muted">{f.is_file ? bytes(f.size) : ""}</span>
              <span className="hidden w-40 text-right text-xs text-muted md:inline">{dt(f.modified_at)}</span>
              <span className="flex w-28 justify-end gap-2 text-xs">
                {f.is_file && <button className="text-brand2" onClick={() => void download(f.name)}>받기</button>}
                {w && f.is_file && ARCHIVE.test(f.name) && <button className="text-brand2" onClick={() => act({ action: "decompress", root: dir, file: f.name }, "압축을 풀었습니다.")}>풀기</button>}
              </span>
            </div>
          ))}
          {list.data.length === 0 && <div className="p-6 text-center text-muted">빈 폴더입니다.</div>}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.path ?? ""}>
        {edit && <div className="space-y-3">
          <Textarea rows={22} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} readOnly={!w} spellCheck={false} />
          {w && <Button loading={busy === "save"} onClick={() => run("save", async () => { await api(`/api/servers/${s.id}/files/content`, { method: "PUT", body: { file: edit.path, content: edit.content } }); await list.reload(); }, "저장했습니다.")}>저장</Button>}
        </div>}
      </Modal>
    </Card>
  );
}
