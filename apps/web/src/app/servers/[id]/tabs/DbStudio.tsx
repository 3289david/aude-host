"use client";
// 관리형 데이터베이스 화면: 연결 정보 / 표(Redis 는 데이터) / SQL 을 한 번에 하나씩
import { useCallback, useEffect, useState } from "react";
import { api, bytes } from "@/lib/api";
import { Loading, Select, Copy, Modal, useApi, useAction, cx, toast, ask } from "@/components/ui";
import type { DbInfo } from "@aude/core/dbAdmin";
import type { DbTable, Grid } from "@aude/core/dbClient";
import type { TabProps } from "../types";

const card = "rounded-3xl border border-line bg-white/[0.02]";
const primary = "rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40";
const ghost = "whitespace-nowrap rounded-full border border-white/20 px-4 py-2 text-sm font-semibold transition hover:border-white/50 disabled:opacity-40";
const LABEL = { mysql: "MySQL", postgresql: "PostgreSQL", redis: "Redis" } as const;
export type DbView = "connect" | "data" | "sql";
type Src = { source?: string };

export const uri = (d: DbInfo, pass: string) => {
  const u = encodeURIComponent(d.user), at = `${d.host}:${d.port}`;
  if (d.kind === "redis") return `redis://${d.user ? u : ""}:${pass}@${at}`;
  return `${d.kind === "mysql" ? "mysql" : "postgresql"}://${u}:${pass}@${at}/${d.database}`;
};
const post = <T,>(id: string, body: Record<string, unknown>) => api<T & { sqlError?: string }>(`/api/servers/${id}/db`, { body });

/** DB 서버의 화면 하나. 접속 계정이 아직 없거나 꺼져 있으면 그 안내부터 */
export function DbStudio({ s, view, source = "self" }: TabProps & Src & { view: DbView }) {
  const d = useApi<DbInfo>(`/api/servers/${s.id}/db?source=${encodeURIComponent(source)}`, [source]);
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const x = d.data;
  if (!x.running && (view !== "connect" || !x.ready)) return (
    <Blank title="데이터베이스가 꺼져 있어요" text="켜고 나면 이 화면을 쓸 수 있어요.">
      {s.permissions.power && <button disabled={!!busy} onClick={() => void run("on", async () => { await api(`/api/servers/${s.id}/power`, { body: { action: "start" } }); setTimeout(() => void d.reload(), 6000); }, "켜는 중이에요.")} className={primary}>켜기</button>}
      <button disabled={!!busy} onClick={() => void run("re", d.reload)} className={ghost}>새로고침</button>
    </Blank>
  );
  if (!x.ready) return (
    <Blank title="접속 정보를 만들어 주세요" text="데이터베이스와 계정을 자동으로 만들고 비밀번호를 정해요.">
      <button disabled={!!busy} onClick={() => void run("prep", async () => { await post(s.id, { action: "prepare" }); await d.reload(); }, "만들었어요.")} className={primary}>{busy === "prep" ? "만드는 중…" : "접속 정보 만들기"}</button>
    </Blank>
  );
  if (view === "connect") return <Connect s={s} d={x} source={source} reload={d.reload} />;
  if (view === "data") return x.kind === "redis" ? <Keys id={s.id} source={source} /> : <Tables id={s.id} source={source} />;
  return <Sql id={s.id} source={source} kind={x.kind} />;
}

function Blank({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return <section className={cx(card, "p-8 text-center")}><h3 className="text-lg font-bold">{title}</h3><p className="mt-1.5 text-sm text-muted">{text}</p><div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div></section>;
}

/* ───────── 연결 ───────── */
function snippets(d: DbInfo): Record<string, string> {
  const e = d.kind === "redis" ? "REDIS_URL" : "DATABASE_URL";
  if (d.kind === "redis") return { "Node.js": `import { createClient } from "redis";\n\nconst redis = createClient({ url: process.env.${e} });\nawait redis.connect();`, Python: `import os, redis\n\nr = redis.from_url(os.environ["${e}"])` };
  if (d.kind === "postgresql") return { "Node.js": `import postgres from "postgres";\n\nconst sql = postgres(process.env.${e});\nconst rows = await sql\`select now()\`;`, Python: `import os, psycopg2\n\nconn = psycopg2.connect(os.environ["${e}"])`, Java: `jdbc:postgresql://${d.host}:${d.port}/${d.database}` };
  return { "Node.js": `import mysql from "mysql2/promise";\n\nconst db = await mysql.createConnection(process.env.${e});\nconst [rows] = await db.query("select now()");`, Python: `import pymysql\n\nconn = pymysql.connect(\n    host="${d.host}", port=${d.port},\n    user="${d.user}", password="비밀번호",\n    database="${d.database}",\n)`, "플러그인 설정": `host: ${d.host}\nport: ${d.port}\ndatabase: ${d.database}\nusername: ${d.user}\npassword: 비밀번호`, Java: `jdbc:mysql://${d.host}:${d.port}/${d.database}` };
}

function Connect({ s, d, source, reload }: { s: TabProps["s"]; d: DbInfo; source: string; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [show, setShow] = useState(false), [lang, setLang] = useState("Node.js");
  const code = snippets(d), full = uri(d, encodeURIComponent(d.password));
  const rows = ([["주소", d.host], ["포트", String(d.port)], ["데이터베이스", d.database], ["사용자", d.user]] as [string, string][]).filter(([, v]) => v);
  const rotate = async () => {
    if (await ask.confirm(`비밀번호를 새로 만들까요? 연결해 둔 프로그램에도 새 비밀번호를 넣어야 해요.${d.kind === "redis" && d.running ? " 바꾸면 잠깐 꺼졌다가 다시 켜져요." : ""}`)) void run("rot", async () => {
      const r = await post<{ restart?: boolean }>(s.id, { action: "rotate", source });
      if (r.sqlError) throw new Error(r.sqlError);
      if (r.restart && s.permissions.power) { await api(`/api/servers/${s.id}/power`, { body: { action: "restart" } }); toast.ok("비밀번호를 바꾸고 다시 켜는 중이에요."); }
      else toast.ok(r.restart ? "바꿨어요. 서버를 다시 켜면 적용돼요." : "비밀번호를 바꿨어요.");
      await reload();
    });
  };
  return (
    <div className="space-y-4">
      {d.weak && (
        <section className="flex flex-wrap items-center gap-4 rounded-3xl border border-warn/50 bg-warn/10 p-5">
          <div className="min-w-0 flex-1 basis-60"><div className="font-bold text-warn">비밀번호를 바꿔 주세요</div><p className="mt-1 text-sm text-white/80">처음에 정해진 비밀번호라 다른 사람이 알아낼 수 있어요.</p></div>
          <button disabled={busy === "rot"} onClick={() => void rotate()} className={primary}>{busy === "rot" ? "바꾸는 중…" : "새 비밀번호 만들기"}</button>
        </section>
      )}
      {source === "self" && <Access s={s} />}
      <section className={cx(card, "p-5 md:p-6")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold">연결 주소</h3>
          <span className="flex items-center gap-2 text-sm text-muted"><i className={cx("h-2 w-2 rounded-full", d.running ? "bg-ok" : "bg-white/40")} />{LABEL[d.kind]} · {d.running ? "켜져 있음" : "꺼져 있음"}</span>
        </div>
        <div className="mt-4 rounded-2xl bg-black/30 p-4">
          <div className="break-all font-mono text-sm leading-6">{show ? full : uri(d, "••••••••")}</div>
          <div className="mt-3 flex gap-2"><button onClick={() => setShow(!show)} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold transition hover:bg-white/10">{show ? "비밀번호 숨기기" : "비밀번호 보기"}</button><Copy text={full} /></div>
        </div>
        <dl className="mt-4 grid gap-x-6 sm:grid-cols-2">
          {rows.map(([k, v]) => <div key={k} className="flex items-center gap-3 border-b border-line/60 py-2.5"><dt className="w-24 shrink-0 text-sm text-muted">{k}</dt><dd className="min-w-0 flex-1 break-all font-mono text-sm">{v}</dd><Copy text={v} /></div>)}
          <div className="flex items-center gap-3 border-b border-line/60 py-2.5"><dt className="w-24 shrink-0 text-sm text-muted">비밀번호</dt><dd className="min-w-0 flex-1 break-all font-mono text-sm">{d.password ? (show ? d.password : "••••••••") : "없음"}</dd>{d.password && <Copy text={d.password} />}</div>
        </dl>
        {d.canRotate && !d.weak && <button disabled={busy === "rot"} className={cx(ghost, "mt-5")} onClick={() => void rotate()}>{busy === "rot" ? "바꾸는 중…" : "비밀번호 새로 만들기"}</button>}
      </section>
      <section className={cx(card, "p-5 md:p-6")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold">코드에서 연결하기</h3>
          <div className="flex items-center gap-2"><Select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="언어" className="!py-2">{Object.keys(code).map((k) => <option key={k} value={k}>{k}</option>)}</Select><Copy text={code[lang]!} /></div>
        </div>
        <pre className="mt-4 overflow-x-auto rounded-2xl bg-black/30 p-4 font-mono text-[13px] leading-6">{code[lang]}</pre>
        {code[lang]!.includes("_URL") && <p className="mt-3 text-sm text-muted">연결 주소를 환경변수 <span className="font-mono text-white/80">{d.kind === "redis" ? "REDIS_URL" : "DATABASE_URL"}</span> 에 넣어 주세요.</p>}
      </section>
    </div>
  );
}

/** IP 제한이 켜져 있을 때: 허용한 곳이 없으면 아무도 연결하지 못하니 여기서 바로 허용한다 */
function Access({ s }: { s: TabProps["s"] }) {
  const d = useApi<{ mode: string; protected: boolean; rules: { action: string }[] }>(s.permissions.settings ? `/api/servers/${s.id}/shield` : null);
  const { busy, run } = useAction();
  if (!d.data || d.data.mode !== "PRIVATE" || !d.data.protected) return null;
  const n = d.data.rules.filter((r) => r.action === "allow").length;
  const allow = (from: "me" | "servers") => void run(from, async () => { await api(`/api/servers/${s.id}/shield`, { body: { from } }); await d.reload(); }, "허용했어요. 1분 안에 적용돼요.");
  return (
    <section className={cx("flex flex-wrap items-center gap-4 rounded-3xl border p-5", n ? "border-line bg-white/[0.02]" : "border-warn/50 bg-warn/10")}>
      <div className="min-w-0 flex-1 basis-60"><div className="font-bold">{n ? `허용한 곳 ${n}개에서만 연결할 수 있어요` : "아직 연결할 수 있는 곳이 없어요"}</div><p className="mt-1 text-sm text-muted">연결할 컴퓨터나 서버를 허용해 주세요.</p></div>
      <div className="flex flex-wrap gap-2">
        <button disabled={!!busy} onClick={() => allow("servers")} className={ghost}>내 Audest 서버 허용</button>
        <button disabled={!!busy} onClick={() => allow("me")} className={ghost}>이 컴퓨터 허용</button>
        <button onClick={() => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main: "settings", sub: "shield" } }))} className={ghost}>IP 관리</button>
      </div>
    </section>
  );
}

/* ───────── 결과 표 ───────── */
function GridView({ g, height = "max-h-[60vh]" }: { g: Grid; height?: string }) {
  // 칸이 좁아 잘린 값은 줄을 눌러서 전부 본다
  const [row, setRow] = useState<(string | null)[] | null>(null);
  if (!g.columns.length) return <p className="p-6 text-center text-sm text-muted">{g.info ?? "보여 줄 내용이 없어요."}</p>;
  return (
    <div className={cx("overflow-auto", height)}>
      <Modal open={!!row} onClose={() => setRow(null)} title="한 줄 자세히">
        <dl className="divide-y divide-line">{row?.map((v, i) => <div key={i} className="py-3"><dt className="flex items-center justify-between gap-3 text-sm text-muted">{g.columns[i]}{v !== null && <Copy text={v} />}</dt><dd className="mt-1 whitespace-pre-wrap break-all font-mono text-sm">{v === null ? <span className="text-muted/60">NULL</span> : v}</dd></div>)}</dl>
      </Modal>
      <table className="w-full border-collapse text-left font-mono text-[13px]">
        <thead className="sticky top-0 bg-[#12141c]"><tr>{g.columns.map((c, i) => <th key={i} className="whitespace-nowrap border-b border-line px-4 py-2.5 font-semibold text-white/80">{c}</th>)}</tr></thead>
        <tbody>{g.rows.map((r, i) => <tr key={i} onClick={() => setRow(r)} className="cursor-pointer border-b border-line/50 last:border-0 hover:bg-white/[0.03]">{r.map((v, j) => <td key={j} className="max-w-xs truncate px-4 py-2 align-top" title={v ?? undefined}>{v === null ? <span className="text-muted/60">NULL</span> : v}</td>)}</tr>)}</tbody>
      </table>
      {g.rows.length === 0 && <p className="p-6 text-center text-sm text-muted">비어 있어요.</p>}
    </div>
  );
}

/* ───────── 표 ───────── */
function Tables({ id, source }: { id: string; source: string }) {
  const [list, setList] = useState<DbTable[] | null>(null), [err, setErr] = useState("");
  const [cur, setCur] = useState<DbTable | null>(null), [page, setPage] = useState(0);
  const [grid, setGrid] = useState<Grid | null>(null), [find, setFind] = useState("");
  const load = useCallback(async () => {
    setErr(""); setList(null);
    try { const r = await post<{ tables: DbTable[] }>(id, { action: "tables", source }); if (r.sqlError) throw new Error(r.sqlError); setList(r.tables); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [id, source]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!cur) return;
    let live = true;
    setGrid(null);
    post<Grid>(id, { action: "rows", source, table: cur.name, schema: cur.schema, page }).then((r) => { if (live) { if (r.sqlError) { toast.err(new Error(r.sqlError)); setCur(null); } else setGrid(r); } }).catch((e) => { if (live) { toast.err(e); setCur(null); } });
    return () => { live = false; };
  }, [id, source, cur, page]);

  if (cur) return (
    <section className={cx(card, "overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <button onClick={() => { setCur(null); setGrid(null); }} aria-label="표 목록으로" className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-white">←</button>
        <h3 className="min-w-0 flex-1 truncate font-mono font-bold">{cur.name}</h3>
        <button disabled={!page || !grid} onClick={() => setPage(page - 1)} className={ghost}>이전</button>
        <span className="text-sm text-muted">{page + 1}쪽</span>
        <button disabled={!grid?.more} onClick={() => setPage(page + 1)} className={ghost}>다음</button>
      </div>
      {grid ? <GridView g={grid} /> : <Loading />}
    </section>
  );
  if (err) return <Blank title="표를 불러오지 못했어요" text={err}><button onClick={() => void load()} className={primary}>다시 시도</button></Blank>;
  if (!list) return <Loading />;
  if (!list.length) return <Blank title="아직 표가 없어요" text="SQL 메뉴에서 만들거나 연결한 프로그램이 만들면 여기에 나와요."><button onClick={() => void load()} className={ghost}>새로고침</button></Blank>;
  const shown = list.filter((x) => x.name.toLowerCase().includes(find.toLowerCase()));
  return (
    <section className={cx(card, "overflow-hidden")}>
      <div className="flex items-center gap-3 border-b border-line px-5 py-3">
        <h3 className="flex-1 font-bold">표 {list.length}개</h3>
        {list.length > 8 && <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="이름 찾기" className="w-40 rounded-full border border-white/15 bg-black/30 px-4 py-2 text-sm outline-none focus:border-accent" />}
        <button onClick={() => void load()} className={ghost}>새로고침</button>
      </div>
      {shown.map((x) => (
        <button key={`${x.schema}.${x.name}`} onClick={() => { setPage(0); setCur(x); }} className="flex w-full items-center gap-4 border-b border-line/60 px-5 py-3.5 text-left transition last:border-0 hover:bg-white/[0.04]">
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d="M4 5h16v14H4zM4 10h16M10 10v9" /></svg>
          <span className="min-w-0 flex-1 truncate font-mono font-semibold">{x.schema && x.schema !== "public" ? `${x.schema}.` : ""}{x.name}</span>
          <span className="shrink-0 text-right text-xs text-muted">{x.rows !== null && `약 ${x.rows.toLocaleString("ko-KR")}줄`}{x.bytes !== null && <span className="block">{bytes(x.bytes)}</span>}</span>
        </button>
      ))}
    </section>
  );
}

/* ───────── Redis 데이터 ───────── */
const left = (n: number) => (n >= 172_800 ? `${Math.round(n / 86_400)}일` : n >= 3600 ? `${Math.round(n / 3600)}시간` : n >= 60 ? `${Math.round(n / 60)}분` : `${n}초`);
function Keys({ id, source }: { id: string; source: string }) {
  type K = { total: number; keys: { key: string; type: string; ttl: number }[]; more: boolean };
  const TYPE: Record<string, string> = { string: "글자", hash: "묶음", list: "목록", set: "집합", zset: "순위", stream: "스트림" };
  const [d, setD] = useState<K | null>(null), [find, setFind] = useState(""), [err, setErr] = useState("");
  const [cur, setCur] = useState<string | null>(null), [grid, setGrid] = useState<Grid | null>(null);
  const load = useCallback(async (q: string) => { setErr(""); try { const r = await post<K>(id, { action: "keys", source, find: q }); if (r.sqlError) throw new Error(r.sqlError); setD(r); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }, [id, source]);
  useEffect(() => { void load(""); }, [load]);
  const open = async (k: string) => { setCur(k); setGrid(null); try { const r = await post<Grid>(id, { action: "key", source, key: k }); if (r.sqlError) throw new Error(r.sqlError); setGrid(r); } catch (e) { toast.err(e); setCur(null); } };
  if (cur) return (
    <section className={cx(card, "overflow-hidden")}>
      <div className="flex items-center gap-3 border-b border-line px-4 py-3"><button onClick={() => setCur(null)} aria-label="목록으로" className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-white">←</button><h3 className="min-w-0 flex-1 truncate font-mono font-bold">{cur}</h3></div>
      {grid ? <GridView g={grid} /> : <Loading />}
    </section>
  );
  if (err) return <Blank title="데이터를 불러오지 못했어요" text={err}><button onClick={() => void load(find)} className={primary}>다시 시도</button></Blank>;
  if (!d) return <Loading />;
  return (
    <section className={cx(card, "overflow-hidden")}>
      <form className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3" onSubmit={(e) => { e.preventDefault(); void load(find); }}>
        <h3 className="mr-auto px-1 font-bold">키 {d.total.toLocaleString("ko-KR")}개</h3>
        <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="키 이름 찾기" className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/30 px-4 py-2 text-sm outline-none focus:border-accent sm:max-w-56" /><button className={ghost}>찾기</button>
      </form>
      {d.keys.map((x) => (
        <button key={x.key} onClick={() => void open(x.key)} className="flex w-full items-center gap-3 border-b border-line/60 px-5 py-3 text-left last:border-0 hover:bg-white/[0.04]">
          <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold">{x.key}</span>{x.ttl > 0 && <span className="text-xs text-muted">{left(x.ttl)} 뒤 삭제</span>}<span className="rounded-lg bg-white/[0.07] px-2 py-0.5 text-xs text-muted">{TYPE[x.type] ?? x.type}</span>
        </button>
      ))}
      {!d.keys.length && <p className="p-8 text-center text-sm text-muted">{find ? "찾는 키가 없어요." : "아직 저장된 데이터가 없어요."}</p>}
      {d.more && <p className="p-4 text-center text-xs text-muted">일부만 보여요. 이름으로 찾아 주세요.</p>}
    </section>
  );
}

/* ───────── SQL ───────── */
const EXAMPLE = {
  mysql: [["표 만들기", "CREATE TABLE users (\n  id INT AUTO_INCREMENT PRIMARY KEY,\n  name VARCHAR(50) NOT NULL,\n  point INT DEFAULT 0\n);"], ["데이터 넣기", "INSERT INTO users (name, point) VALUES ('Steve', 100);"], ["데이터 보기", "SELECT * FROM users;"]],
  postgresql: [["표 만들기", "CREATE TABLE users (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  point INT DEFAULT 0\n);"], ["데이터 넣기", "INSERT INTO users (name, point) VALUES ('Steve', 100);"], ["데이터 보기", "SELECT * FROM users;"]],
  redis: [["값 넣기", "SET user:1 Steve"], ["값 보기", "GET user:1"], ["키 목록", "SCAN 0 COUNT 100"]],
} as const;
const DANGER = /^\s*(drop|truncate|flushall|flushdb)\b|^\s*(delete\s+from|update)\s+(?![\s\S]*\bwhere\b)/i;

function Sql({ id, source, kind }: { id: string; source: string; kind: DbInfo["kind"] }) {
  const [text, setText] = useState(""), [grid, setGrid] = useState<Grid | null>(null), [err, setErr] = useState("");
  const { busy, run } = useAction();
  const go = async () => {
    if (!text.trim() || busy) return;
    if (DANGER.test(text) && !(await ask.confirm("데이터가 모두 지워지거나 바뀔 수 있는 명령이에요. 실행할까요?"))) return;
    void run("sql", async () => { setErr(""); const r = await post<Grid>(id, { action: "run", source, text }); if (r.sqlError) { setGrid(null); setErr(r.sqlError); } else setGrid(r); });
  };
  return (
    <div className="space-y-4">
      <section className={cx(card, "overflow-hidden")}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void go(); } }} rows={7} spellCheck={false} aria-label={kind === "redis" ? "명령어" : "SQL"}
          placeholder={kind === "redis" ? "GET user:1" : "SELECT * FROM users;"} className="block w-full resize-y bg-black/30 p-5 font-mono text-sm leading-6 outline-none" />
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
          {EXAMPLE[kind].map(([n, q]) => <button key={n} onClick={() => setText(q)} className="rounded-full bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/[0.12]">{n}</button>)}
          <button disabled={!text.trim() || !!busy} onClick={() => void go()} className={cx(primary, "ml-auto")}>{busy ? "실행 중…" : "실행"}</button>
        </div>
      </section>
      {err && <section className="rounded-3xl border border-bad/40 bg-bad/10 p-5"><div className="font-bold text-bad">실행하지 못했어요</div><div className="mt-1.5 break-words font-mono text-sm text-white/80">{err}</div></section>}
      {grid && <section className={cx(card, "overflow-hidden")}>{grid.columns.length > 0 && <div className="border-b border-line px-5 py-3 text-sm text-muted">{grid.rows.length}줄{grid.more && " (앞부분만 보여요)"}{grid.info && ` · ${grid.info}`}</div>}<GridView g={grid} height="max-h-[45vh]" /></section>}
    </div>
  );
}

/* ───────── 서버 안에서 만든 MySQL 하나 ───────── */
export function DbOne({ s, reload, source, name, onBack }: TabProps & { source: string; name: string; onBack: () => void }) {
  const [view, setView] = useState<DbView>("connect");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={onBack} aria-label="데이터베이스 목록으로" className="grid h-10 w-10 place-items-center rounded-full border border-line text-muted hover:text-white">←</button>
        <h3 className="min-w-0 flex-1 truncate font-mono text-lg font-bold">{name}</h3>
        <div className="flex w-full gap-1 rounded-full border border-line bg-white/[0.03] p-1 sm:w-auto">
          {([["connect", "연결"], ["data", "표"], ["sql", "SQL"]] as const).map(([id, label]) => <button key={id} onClick={() => setView(id)} className={cx("flex-1 rounded-full px-5 py-2 text-sm font-semibold transition", view === id ? "bg-accent text-white" : "text-white/70 hover:text-white")}>{label}</button>)}
        </div>
      </div>
      <DbStudio s={s} reload={reload} source={source} view={view} />
    </div>
  );
}
