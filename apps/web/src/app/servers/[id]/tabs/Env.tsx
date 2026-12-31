"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Loading, useAction, cx } from "@/components/ui";
import { envRows, mergeEnv } from "@aude/core/envFile";
import type { TabProps } from "../types";

type Row = { k: string; v: string; show?: boolean; /** 코드에서 찾은 이름. 값을 넣기 전에는 저장하지 않는다 */ ghost?: boolean };
const FILE = "/.env";
const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const secret = (k: string) => /TOKEN|SECRET|PASSWORD|KEY/i.test(k);

const parse = (t: string): Row[] => envRows(t);
const live = (rows: Row[]) => rows.filter((r) => r.k.trim() && !(r.ghost && !r.v)).map((r) => ({ k: r.k.trim(), v: r.v }));

/** 이 서버의 환경변수 (서버마다 하나, 서버 폴더의 .env 파일) */
export function Env({ s, uses = [] }: TabProps & { /** 코드에서 읽는 이름: 아직 없으면 빈 줄로 미리 넣어 준다 */ uses?: { name: string; optional: boolean; file: string }[] }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  // base: 파일에 있던 글. 고친 줄만 바꿔서 주석과 여러 줄로 된 값을 지킨다
  const [saved, setSaved] = useState(""), [base, setBase] = useState(""), [err, setErr] = useState("");
  const [bulk, setBulk] = useState(false);
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  const canWrite = s.permissions["files.write"];

  const withUses = (p: Row[]): Row[] => { const all = [...p, ...uses.filter((u) => !p.some((r) => r.k === u.name)).map((u) => ({ k: u.name, v: "", ghost: true }))]; return all.length ? all : [{ k: "", v: "" }]; };
  useEffect(() => {
    const load = async () => {
      const text = await api<{ content: string }>(`/api/servers/${s.id}/files/content?file=${encodeURIComponent(FILE)}`).then((r) => r.content, async (e: unknown) => {
        // 파일이 없을 때만 빈 화면으로 시작한다. 읽지 못했는데 저장하면 원래 값이 사라진다
        if ((await api<{ name: string }[]>(`/api/servers/${s.id}/files?dir=%2F`)).some((f) => f.name === ".env")) throw e;
        return "";
      });
      setRows(withUses(parse(text))); setBase(text); setSaved(mergeEnv(text, live(parse(text))));
    };
    load().catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [s.id]);

  const hint = (k: string) => { const u = uses.find((x) => x.name === k); return u ? (u.optional ? "값 (비워도 돼요)" : `${u.file} 에서 써요`) : "값"; };
  if (!rows) return <Loading error={err} />;
  const bad = rows.filter((r) => r.k.trim() && !KEY.test(r.k.trim()));
  const dupe = rows.map((r) => r.k.trim()).filter((k, i, a) => k && a.indexOf(k) !== i);
  const next = bulk ? (text.trim() ? `${text.trimEnd()}\n` : "") : mergeEnv(base, live(rows));
  const changed = next !== saved;
  const set = (i: number, r: Partial<Row>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...r } : x)));

  const save = () => run("save", async () => {
    await api(`/api/servers/${s.id}/files/content`, { method: "PUT", body: { file: FILE, content: next } });
    if (bulk) { setRows(parse(text).length ? parse(text) : [{ k: "", v: "" }]); setBulk(false); }
    setSaved(next); setBase(next);
  }, "저장했어요. 서버를 다시 켜면 적용돼요.");

  return (
    <div className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="py-2 text-sm text-muted">넣은 값은 <span className="font-mono">.env</span> 파일에 저장돼요.</p>
        </div>
        <button onClick={() => { if (!bulk) setText(next); else { setBase(text); setRows(parse(text).length ? parse(text) : [{ k: "", v: "" }]); } setBulk(!bulk); }} className="rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-white/30 hover:text-white">
          {bulk ? "한 줄씩 보기" : ".env 붙여넣기"}
        </button>
      </div>

      {bulk ? (
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} spellCheck={false} placeholder={"DISCORD_TOKEN=...\nDATABASE_URL=..."}
          className="mt-5 w-full resize-y rounded-2xl border border-line bg-black/30 p-4 font-mono text-sm outline-none focus:border-accent" />
      ) : (
        <div className="mt-5 space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
              <input value={r.k} disabled={!canWrite} onChange={(e) => set(i, { k: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") })} placeholder="이름 (예: DISCORD_TOKEN)" spellCheck={false}
                className={cx("rounded-2xl border bg-white/[0.03] px-4 py-3 font-mono text-sm outline-none focus:border-accent", bad.includes(r) || dupe.includes(r.k.trim()) ? "border-bad" : "border-line")} />
              <div className="relative order-3 col-span-2 sm:order-none sm:col-span-1">
                <input value={r.v} disabled={!canWrite} type={secret(r.k) && !r.show ? "password" : "text"} onChange={(e) => set(i, { v: e.target.value })} placeholder={hint(r.k)} spellCheck={false}
                  className="w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 pr-14 font-mono text-sm outline-none focus:border-accent" />
                {secret(r.k) && r.v && <button onClick={() => set(i, { show: !r.show })} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted hover:text-white">{r.show ? "숨기기" : "보기"}</button>}
              </div>
              <button disabled={!canWrite} onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ k: "", v: "" }])} aria-label="지우기" className="grid w-11 place-items-center rounded-2xl text-lg text-muted transition hover:bg-white/5 hover:text-bad">×</button>
            </div>
          ))}
          {canWrite && <button onClick={() => setRows([...rows, { k: "", v: "" }])} className="mt-1 rounded-2xl border border-dashed border-white/20 px-4 py-2.5 text-sm text-muted transition hover:border-white/40 hover:text-white">+ 추가</button>}
        </div>
      )}

      {dupe.length > 0 && <p className="mt-3 text-sm text-bad">같은 이름이 두 번 있어요: {[...new Set(dupe)].join(", ")}</p>}
      {canWrite && (
        <div className="mt-6 flex items-center gap-3">
          <button disabled={!changed || busy === "save" || (!bulk && (dupe.length > 0 || bad.length > 0))} onClick={() => void save()} className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{busy === "save" ? "저장 중…" : "저장"}</button>
          {changed && <span className="text-sm text-warn">저장하지 않은 변경이 있어요</span>}
        </div>
      )}
    </div>
  );
}
