"use client";
// Aude Link 관리 패널의 호스팅 기능들: 전원 · 파일 · 백업 · 플러그인 · 월드 설정
// 모두 내 PC 의 Aude Link 앱이 서버 폴더에서 한다.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAction, cx, ask, toast } from "@/components/ui";

export const rpc = <T,>(id: string, op: string, args: Record<string, unknown> = {}) =>
  api<{ result: T }>(`/api/tunnels/${id}/rpc`, { body: { op, args } }).then((r) => r.result);

const card = "rounded-3xl border border-line bg-white/[0.02] p-6";
const small = "rounded-full border border-line px-3 py-1 text-xs font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-40";
const size = (n: number) => n >= 1 << 30 ? `${(n / (1 << 30)).toFixed(1)} GB` : n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;
const when = (s: string) => new Date(s).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** 앱이 없거나 폴더를 안 골랐을 때 */
function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reload = useCallback(async () => { setErr(null); try { setData(await load()); } catch (e) { setErr((e as Error).message); } }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); }, [reload]);
  return { data, err, reload };
}
function Problem({ err }: { err: string }) {
  return <div className={card}><p className="py-8 text-center text-sm text-muted">{err}</p></div>;
}

/** 머리의 전원 버튼 (앱이 서버를 직접 켠다) */
export function Power({ id, on }: { id: string; on: boolean }) {
  const { busy, run } = useAction();
  const go = (op: string, msg: string) => run(op, () => rpc(id, op), msg);
  const btn = "rounded-full px-5 py-2.5 text-sm font-bold transition disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button disabled={on || !!busy} onClick={() => go("power.start", "켜는 중이에요.")} className={cx(btn, "bg-ok text-[#05060a] hover:-translate-y-px")}>켜기</button>
      <button disabled={!on || !!busy} onClick={() => go("power.restart", "다시 켜는 중이에요.")} className={cx(btn, "border border-white/20 hover:border-white/50")}>재시작</button>
      <button disabled={!on || !!busy} onClick={() => go("power.stop", "껐어요.")} className={cx(btn, "border border-white/20 hover:border-white/50")}>끄기</button>
    </div>
  );
}

/** 파일 */
export function Files({ id }: { id: string }) {
  const [path, setPath] = useState("");
  const [edit, setEdit] = useState<{ path: string; text: string } | null>(null);
  const { busy, run } = useAction();
  const list = useLoad(() => rpc<{ name: string; dir: boolean; size: number; mtime: string }[]>(id, "files.list", { path }), [id, path]);
  const join = (n: string) => (path ? `${path}/${n}` : n);
  const open = (n: string) => run(`o${n}`, async () => {
    const r = await rpc<{ text?: string; binary?: boolean }>(id, "files.read", { path: join(n) });
    if (r.binary) { toast.err(new Error("글자로 된 파일만 열 수 있어요.")); return; }
    setEdit({ path: join(n), text: r.text ?? "" });
  });
  if (edit) return (
    <section className={card}>
      <div className="mb-3 flex items-center gap-2"><span className="min-w-0 flex-1 truncate font-mono text-sm">{edit.path}</span>
        <button onClick={() => setEdit(null)} className={small}>닫기</button>
        <button disabled={busy === "save"} onClick={() => void run("save", () => rpc(id, "files.write", { path: edit.path, text: edit.text }), "저장했어요.")} className="rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#05060a]">저장</button></div>
      <textarea value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} spellCheck={false} className="h-[60vh] w-full rounded-2xl border border-line bg-[#07080c] p-4 font-mono text-[13px] outline-none focus:border-accent" />
    </section>
  );
  if (list.err) return <Problem err={list.err} />;
  const parts = path ? path.split("/") : [];
  return (
    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center gap-1 text-sm">
        <button onClick={() => setPath("")} className="font-semibold hover:text-accent">서버 폴더</button>
        {parts.map((p, i) => <span key={i} className="flex items-center gap-1"><span className="text-muted">/</span><button onClick={() => setPath(parts.slice(0, i + 1).join("/"))} className="hover:text-accent">{p}</button></span>)}
        <span className="ml-auto flex gap-1.5">
          <button onClick={async () => { const n = await ask.prompt("새 파일 이름", "", { ok: "만들기" }); if (n?.trim()) void run("nf", async () => { await rpc(id, "files.write", { path: join(n.trim()), text: "" }); await list.reload(); }); }} className={small}>새 파일</button>
          <button onClick={async () => { const n = await ask.prompt("새 폴더 이름", "", { ok: "만들기" }); if (n?.trim()) void run("nd", async () => { await rpc(id, "files.mkdir", { path: join(n.trim()) }); await list.reload(); }); }} className={small}>새 폴더</button>
        </span>
      </div>
      {!list.data ? <p className="text-sm text-muted">불러오는 중</p> : (
        <div className="divide-y divide-line">
          {path && <button onClick={() => setPath(parts.slice(0, -1).join("/"))} className="block w-full py-2 text-left text-sm text-muted hover:text-white">..</button>}
          {list.data.map((f) => (
            <div key={f.name} className="group flex items-center gap-3 py-2 text-sm">
              <button onClick={() => (f.dir ? setPath(join(f.name)) : void open(f.name))} className="min-w-0 flex-1 truncate text-left hover:text-accent">{f.dir ? "▸ " : ""}{f.name}</button>
              <span className="w-20 text-right text-xs text-muted">{f.dir ? "" : size(f.size)}</span>
              <span className="hidden w-28 text-right text-xs text-muted sm:inline">{when(f.mtime)}</span>
              <button onClick={async () => { const n = await ask.prompt("새 이름", f.name, { ok: "바꾸기" }); if (n?.trim() && n !== f.name) void run("rn", async () => { await rpc(id, "files.rename", { from: join(f.name), to: join(n.trim()) }); await list.reload(); }); }} className={cx(small, "opacity-0 group-hover:opacity-100")}>이름</button>
              <button onClick={async () => { if (await ask.confirm(`${f.name} 을(를) 지울까요?`)) void run("rm", async () => { await rpc(id, "files.delete", { path: join(f.name) }); await list.reload(); }, "지웠어요."); }} className={cx(small, "opacity-0 group-hover:opacity-100 hover:border-bad/60 hover:text-bad")}>지우기</button>
            </div>
          ))}
          {list.data.length === 0 && <p className="py-6 text-center text-sm text-muted">비어 있어요.</p>}
        </div>
      )}
    </section>
  );
}

/** 백업 */
export function Backups({ id }: { id: string }) {
  const { busy, run } = useAction();
  const list = useLoad(() => rpc<{ name: string; size: number; mtime: string }[]>(id, "backups.list"), [id]);
  if (list.err) return <Problem err={list.err} />;
  return (
    <section className={card}>
      <div className="mb-4 flex items-center gap-3"><h2 className="flex-1 text-lg font-bold">백업 <span className="text-muted">{list.data?.length ?? 0} / 10</span></h2>
        <button disabled={busy === "mk"} onClick={() => void run("mk", async () => { await rpc(id, "backups.create"); await list.reload(); }, "백업했어요.")} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "mk" ? "백업 중" : "지금 백업"}</button></div>
      {!list.data ? <p className="text-sm text-muted">불러오는 중</p> : list.data.length === 0 ? <p className="py-6 text-center text-sm text-muted">아직 없어요.</p> : (
        <div className="divide-y divide-line">
          {list.data.map((b) => (
            <div key={b.name} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{when(b.mtime)}</span>
              <span className="text-xs text-muted">{size(b.size)}</span>
              <button disabled={!!busy} onClick={async () => { if (await ask.confirm("이 백업으로 되돌릴까요? 지금 파일을 덮어써요. 서버는 꺼져 있어야 해요.")) void run("rs", () => rpc(id, "backups.restore", { name: b.name }), "되돌렸어요."); }} className={small}>되돌리기</button>
              <button disabled={!!busy} onClick={async () => { if (await ask.confirm("이 백업을 지울까요?")) void run("rm", async () => { await rpc(id, "backups.delete", { name: b.name }); await list.reload(); }); }} className={cx(small, "hover:border-bad/60 hover:text-bad")}>지우기</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

type Hit = { id: string; title: string; description: string; icon: string | null; downloads: number };
/** 플러그인: 설치된 것 + Modrinth 검색 설치 */
export function Plugins({ id }: { id: string }) {
  const { busy, run } = useAction();
  const list = useLoad(() => rpc<{ name: string; size: number }[]>(id, "plugins.list"), [id]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const search = () => run("s", async () => setHits(await api<Hit[]>(`/api/tunnels/${id}/plugins?q=${encodeURIComponent(q)}`)));
  useEffect(() => { void search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (list.err) return <Problem err={list.err} />;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <section className={card}>
        <h2 className="mb-3 text-lg font-bold">설치됨 <span className="text-muted">{list.data?.length ?? 0}</span></h2>
        {!list.data ? <p className="text-sm text-muted">불러오는 중</p> : list.data.length === 0 ? <p className="py-6 text-center text-sm text-muted">없어요.</p> : (
          <div className="divide-y divide-line">
            {list.data.map((p) => (
              <div key={p.name} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate">{p.name.replace(/\.jar$/i, "")}</span>
                <button disabled={!!busy} onClick={async () => { if (await ask.confirm(`${p.name} 을(를) 지울까요?`)) void run("rm", async () => { await rpc(id, "plugins.remove", { name: p.name }); await list.reload(); }, "지웠어요. 다시 켜면 적용돼요."); }} className={cx(small, "hover:border-bad/60 hover:text-bad")}>지우기</button></div>
            ))}
          </div>
        )}
      </section>
      <section className={card}>
        <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="플러그인 검색" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-sm outline-none focus:border-accent" />
          <button className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a]">검색</button>
        </form>
        {!hits ? <p className="text-sm text-muted">불러오는 중</p> : (
          <div className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {hits.map((h) => (
              <div key={h.id} className="flex items-center gap-3 py-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {h.icon ? <img src={h.icon} alt="" className="h-9 w-9 rounded-lg" /> : <span className="h-9 w-9 rounded-lg bg-white/5" />}
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{h.title}</div><div className="truncate text-xs text-muted">{h.description}</div></div>
                <button disabled={!!busy} onClick={() => void run(`i${h.id}`, async () => { await api(`/api/tunnels/${id}/plugins`, { body: { projectId: h.id } }); await list.reload(); }, "설치했어요. 다시 켜면 적용돼요.")} className={small}>{busy === `i${h.id}` ? "설치 중" : "설치"}</button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/** 월드 설정 (server.properties) */
const PROPS: { key: string; label: string; type: "text" | "bool" | "num" | "pick"; options?: [string, string][] }[] = [
  { key: "motd", label: "서버 소개", type: "text" },
  { key: "max-players", label: "최대 인원", type: "num" },
  { key: "gamemode", label: "게임 모드", type: "pick", options: [["survival", "서바이벌"], ["creative", "크리에이티브"], ["adventure", "모험"], ["spectator", "관전"]] },
  { key: "difficulty", label: "난이도", type: "pick", options: [["peaceful", "평화로움"], ["easy", "쉬움"], ["normal", "보통"], ["hard", "어려움"]] },
  { key: "pvp", label: "PvP", type: "bool" },
  { key: "white-list", label: "화이트리스트", type: "bool" },
  { key: "online-mode", label: "정품 인증", type: "bool" },
  { key: "allow-flight", label: "비행 허용", type: "bool" },
  { key: "spawn-protection", label: "스폰 보호 범위", type: "num" },
  { key: "view-distance", label: "시야 거리", type: "num" },
];
export function World({ id }: { id: string }) {
  const { busy, run } = useAction();
  const props = useLoad(() => rpc<Record<string, string>>(id, "props.get"), [id]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (props.err) return <Problem err={props.err} />;
  if (!props.data) return <div className={card}><p className="text-sm text-muted">불러오는 중</p></div>;
  const v = (k: string) => draft[k] ?? props.data![k] ?? "";
  const changed = Object.keys(draft).length > 0;
  return (
    <section className={card}>
      <div className="divide-y divide-line">
        {PROPS.map((p) => (
          <div key={p.key} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1 font-semibold">{p.label}</span>
            {p.type === "bool" ? (
              <button onClick={() => setDraft({ ...draft, [p.key]: v(p.key) === "true" ? "false" : "true" })}
                className={cx("relative h-7 w-12 rounded-full transition", v(p.key) === "true" ? "bg-accent" : "bg-white/15")}><i className={cx("absolute top-1 h-5 w-5 rounded-full bg-white transition-all", v(p.key) === "true" ? "left-6" : "left-1")} /></button>
            ) : p.type === "pick" ? (
              <select value={v(p.key)} onChange={(e) => setDraft({ ...draft, [p.key]: e.target.value })} className="rounded-full border border-line bg-[#0e1018] px-4 py-2 text-sm">
                {p.options!.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
              </select>
            ) : (
              <input value={v(p.key)} onChange={(e) => setDraft({ ...draft, [p.key]: p.type === "num" ? e.target.value.replace(/\D/g, "") : e.target.value })} className={cx("rounded-full border border-line bg-white/[0.03] px-4 py-2 text-sm outline-none focus:border-accent", p.type === "num" ? "w-28" : "w-full sm:w-80")} />
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <button disabled={!changed || busy === "save"} onClick={() => void run("save", async () => { await rpc(id, "props.set", { values: draft }); setDraft({}); await props.reload(); }, "저장했어요. 다시 켜면 적용돼요.")} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">저장</button>
      </div>
    </section>
  );
}
