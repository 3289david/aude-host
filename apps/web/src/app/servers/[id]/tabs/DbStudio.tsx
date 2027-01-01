"use client";
// 관리형 데이터베이스 화면: 연결 정보 / 표(Redis 는 데이터) / SQL 을 한 번에 하나씩
import { useCallback, useEffect, useState } from "react";
import { api, bytes } from "@/lib/api";
import { Loading, Select, Copy, Modal, useApi, useAction, cx, toast, ask } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";
import type { DbInfo } from "@aude/core/dbAdmin";
import type { DbColumn, DbTable, Grid, RowValues, TablePage } from "@aude/core/dbClient";
import { PluginInfo } from "./LinkDb";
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
  if (view === "data") return x.kind === "redis" ? <Keys id={s.id} source={source} /> : <Tables id={s.id} source={source} kind={x.kind} />;
  return (
    <div className="space-y-4">
      {source === "self" && s.permissions.ai && s.aiReady && (
        <section className={cx(card, "flex flex-wrap items-center gap-3 px-5 py-4")}>
          <p className="min-w-0 flex-1 basis-52 text-sm text-white/80">{x.kind === "redis" ? "명령어를 몰라도 AI에게 말로 부탁할 수 있어요." : "SQL을 몰라도 AI에게 말로 부탁할 수 있어요."}</p>
          <button onClick={() => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main: "ai" } }))} className={ghost}>AI에게 부탁하기</button>
        </section>
      )}
      <Sql id={s.id} source={source} kind={x.kind} />
    </div>
  );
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
      {source === "self" && <LinkBot id={s.id} d={d} />}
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
      <Folds><Fold title="코드에서 연결하기" sub="연결하는 코드를 복사할 수 있어요." button="보기">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex items-center gap-2"><Select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="언어" className="!py-2">{Object.keys(code).map((k) => <option key={k} value={k}>{k}</option>)}</Select><Copy text={code[lang]!} /></div>
        </div>
        <pre className="mt-4 overflow-x-auto rounded-2xl bg-black/30 p-4 font-mono text-[13px] leading-6">{code[lang]}</pre>
        {code[lang]!.includes("_URL") && <p className="mt-3 text-sm text-muted">연결 주소를 환경변수 <span className="font-mono text-white/80">{d.kind === "redis" ? "REDIS_URL" : "DATABASE_URL"}</span> 에 넣어 주세요.</p>}
      </Fold></Folds>
    </div>
  );
}

/** 봇 · 앱을 고르면 그 서버의 환경변수에 접속 정보를 넣어 준다 */
function LinkBot({ id, d }: { id: string; d: DbInfo }) {
  type T = { id: string; name: string; category: string };
  const [open, setOpen] = useState(false), [list, setList] = useState<T[] | null>(null), [done, setDone] = useState<{ t: T; names: string[] } | null>(null);
  const { busy, run } = useAction();
  const start = () => { setOpen(true); setDone(null); setList(null); post<{ servers: T[] }>(id, { action: "targets" }).then((r) => setList(r.servers)).catch((e) => { toast.err(e); setOpen(false); }); };
  const link = (t: T) => run(t.id, async () => {
    // 마인크래프트는 플러그인마다 설정 파일이 달라서 넣을 값을 보여 준다
    if (t.category === "MINECRAFT") return setDone({ t, names: [] });
    const go = (replace: boolean) => post<{ envNames: string[] }>(id, { action: "link", target: t.id, replace });
    let r: { envNames: string[] };
    try { r = await go(false); } catch (e) {
      if (!(e instanceof Error) || !e.message.includes("이미 다른 데이터베이스")) throw e;
      if (!(await ask.confirm(`${t.name}에 이미 다른 데이터베이스가 연결되어 있어요. 이 데이터베이스로 바꿀까요?`))) return;
      r = await go(true);
    }
    setDone({ t, names: r.envNames });
  });
  return (
    <section className={cx(card, "flex flex-wrap items-center gap-4 p-5 md:p-6")}>
      <div className="min-w-0 flex-1 basis-60"><h3 className="text-lg font-bold">내 서버에 연결하기</h3><p className="mt-1 text-sm text-muted">봇이나 마인크래프트 서버에 이 데이터베이스를 연결해요.</p></div>
      <button onClick={start} className={primary}>서버 고르기</button>
      <Modal open={open} onClose={() => setOpen(false)} title={done ? (done.t.category === "MINECRAFT" ? "플러그인에 넣을 접속 정보" : "연결했어요") : "어디에 연결할까요?"}>
        {done?.t.category === "MINECRAFT" ? <PluginInfo d={d} /> : done ? (
          <div className="space-y-4 text-sm">
            <p>{done.t.name}의 환경변수에 접속 정보를 넣었어요. 다시 켜면 적용돼요.</p>
            <p className="text-muted">봇 코드에서 <span className="font-mono text-white/80">{done.names[0]}</span> 을(를) 읽으면 연결돼요.</p>
            <button disabled={!!busy} onClick={() => void run("re", async () => { await api(`/api/servers/${done.t.id}/power`, { body: { action: "restart" } }); setOpen(false); }, "다시 켜는 중이에요.")} className={cx(primary, "w-full !py-3")}>{busy === "re" ? "켜는 중…" : "지금 다시 켜기"}</button>
          </div>
        ) : !list ? <Loading /> : list.length === 0 ? (
          <div className="space-y-4 text-center text-sm"><p className="text-muted">연결할 서버가 아직 없어요.</p><a href="/order" className={cx(primary, "inline-block")}>서버 만들기</a></div>
        ) : (
          <div className="space-y-2">{list.map((t) => (
            <button key={t.id} disabled={!!busy} onClick={() => void link(t)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-5 py-4 text-left transition hover:border-white/40 disabled:opacity-50">
              <span className="min-w-0 flex-1"><span className="block truncate font-bold">{t.name}</span><span className="text-xs text-muted">{t.category === "MINECRAFT" ? "마인크래프트" : t.category === "APP" ? "앱" : t.category === "DISCORD_BOT" ? "디스코드 봇" : "텔레그램 봇"}</span></span>
              <span className="text-sm font-semibold text-accent">{busy === t.id ? "연결하는 중…" : "연결"}</span>
            </button>
          ))}</div>
        )}
      </Modal>
    </section>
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
function GridView({ g, height = "max-h-[60vh]", onRow }: { g: Grid; height?: string; onRow?: (i: number) => void }) {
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
        <tbody>{g.rows.map((r, i) => <tr key={i} onClick={() => (onRow ? onRow(i) : setRow(r))} className="cursor-pointer border-b border-line/50 last:border-0 hover:bg-white/[0.03]">{r.map((v, j) => <td key={j} className="max-w-xs truncate px-4 py-2 align-top" title={v ?? undefined}>{v === null ? <span className="text-muted/60">NULL</span> : v}</td>)}</tr>)}</tbody>
      </table>
      {g.rows.length === 0 && <p className="p-6 text-center text-sm text-muted">비어 있어요.</p>}
    </div>
  );
}

/* ───────── 표 ───────── */
type Kind = DbInfo["kind"];
const quote = (kind: Kind, n: string) => (kind === "mysql" ? `\`${n.replaceAll("`", "``")}\`` : `"${n.replaceAll('"', '""')}"`);
const TYPES: Record<string, { label: string; mysql: string; pg: string }> = {
  text: { label: "글자", mysql: "text", pg: "text" }, int: { label: "숫자", mysql: "bigint", pg: "bigint" }, float: { label: "소수", mysql: "double", pg: "double precision" },
  bool: { label: "참 · 거짓", mysql: "boolean", pg: "boolean" }, time: { label: "날짜 · 시간", mysql: "datetime", pg: "timestamptz" },
};
// 대문자는 SQL 에서 헷갈리기 쉬워 소문자로 맞춘다. PostgreSQL 이름은 63바이트까지
const clean = (v: string) => v.replace(/\s/g, "_").toLowerCase();
const nameOk = (n: string) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(n) && new TextEncoder().encode(n).length <= 63;

/** SQL 없이 표 만들기. 번호(id) 칸은 자동으로 붙어서 만든 뒤 바로 고치고 지울 수 있다 */
function NewTable({ id, source, kind, onClose, onDone }: { id: string; source: string; kind: Kind; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [name, setName] = useState(""), [err, setErr] = useState("");
  const [cols, setCols] = useState([{ name: "", type: "text" }]);
  const put = (i: number, x: Partial<{ name: string; type: string }>) => setCols(cols.map((c, j) => (j === i ? { ...c, ...x } : c)));
  const names = cols.map((c) => c.name).filter(Boolean);
  const wrong = (name && !nameOk(name)) || names.some((n) => !nameOk(n)) ? "이름에는 글자, 숫자, _ 만 쓸 수 있어요." : names.includes("id") ? "id 칸은 자동으로 들어가요." : new Set(names).size !== names.length ? "이름이 같은 칸이 있어요." : "";
  const save = () => run("new", async () => {
    setErr("");
    const q = (n: string) => quote(kind, n), my = kind === "mysql";
    const list = [my ? "`id` bigint auto_increment primary key" : '"id" bigint generated always as identity primary key', ...cols.filter((c) => c.name).map((c) => `${q(c.name)} ${TYPES[c.type]![my ? "mysql" : "pg"]}`)];
    const r = await post(id, { action: "run", source, text: `create table ${q(name)} (${list.join(", ")})` });
    if (r.sqlError) { setErr(/already exists/i.test(r.sqlError) ? "같은 이름의 표가 이미 있어요." : r.sqlError); return; }
    toast.ok("표를 만들었어요."); onDone();
  });
  return (
    <Modal open onClose={onClose} title="표 만들기">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div><label htmlFor="t-name" className="mb-1.5 block text-sm font-bold">표 이름</label><input id="t-name" value={name} onChange={(e) => setName(clean(e.target.value))} placeholder="users" autoComplete="off" spellCheck={false} className={field} /></div>
        <div>
          <div className="mb-1.5 text-sm font-bold">저장할 것</div>
          <div className="space-y-2">{cols.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input value={c.name} onChange={(e) => put(i, { name: clean(e.target.value) })} placeholder={["nickname", "point", "joined_at"][i] ?? "이름"} aria-label={`${i + 1}번째 칸 이름`} autoComplete="off" spellCheck={false} className={cx(field, "min-w-0 flex-1")} />
              <div className="w-32 shrink-0"><Select value={c.type} onChange={(e) => put(i, { type: e.target.value })} aria-label={`${i + 1}번째 칸 종류`}>{Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</Select></div>
              <button type="button" disabled={cols.length === 1} onClick={() => setCols(cols.filter((_, j) => j !== i))} aria-label={`${i + 1}번째 칸 빼기`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:text-white disabled:opacity-30">×</button>
            </div>
          ))}</div>
          {cols.length < 30 && <button type="button" onClick={() => setCols([...cols, { name: "", type: "text" }])} className={cx(ghost, "mt-3")}>칸 추가</button>}
        </div>
        {(wrong || err) && <p className="break-words text-sm text-bad" role="alert">{wrong || err}</p>}
        <button disabled={!!busy || !name || !names.length || !!wrong} className={cx(primary, "w-full !py-3")}>{busy ? "만드는 중…" : "만들기"}</button>
      </form>
    </Modal>
  );
}

function Tables({ id, source, kind }: { id: string; source: string; kind: Kind }) {
  const [make, setMake] = useState(false);
  const { busy, run } = useAction();
  const [list, setList] = useState<DbTable[] | null>(null), [err, setErr] = useState("");
  const [cur, setCur] = useState<DbTable | null>(null), [page, setPage] = useState(0);
  const [grid, setGrid] = useState<TablePage | null>(null), [find, setFind] = useState("");
  const [open, setOpen] = useState<string[] | "new" | null>(null), [tick, setTick] = useState(0);
  const load = useCallback(async () => {
    setErr(""); setList(null);
    try { const r = await post<{ tables: DbTable[] }>(id, { action: "tables", source }); if (r.sqlError) throw new Error(r.sqlError); setList(r.tables); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [id, source]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!cur) return;
    let live = true;
    post<TablePage>(id, { action: "rows", source, table: cur.name, schema: cur.schema, page }).then((r) => { if (live) { if (r.sqlError) { toast.err(new Error(r.sqlError)); setCur(null); } else setGrid(r); } }).catch((e) => { if (live) { toast.err(e); setCur(null); } });
    return () => { live = false; };
  }, [id, source, cur, page, tick]);

  const maker = make && <NewTable id={id} source={source} kind={kind} onClose={() => setMake(false)} onDone={() => { setMake(false); void load(); }} />;
  const drop = async () => {
    if (!cur || !(await ask.confirm(`${cur.name} 표를 지울까요? 안에 있는 데이터도 모두 사라지고 되돌릴 수 없어요.`))) return;
    void run("drop", async () => {
      const r = await post(id, { action: "run", source, text: `drop table ${cur.schema ? `${quote(kind, cur.schema)}.` : ""}${quote(kind, cur.name)}` });
      if (r.sqlError) throw new Error(/depend|foreign key/i.test(r.sqlError) ? "다른 표와 연결되어 있어서 지울 수 없어요." : r.sqlError);
      toast.ok("표를 지웠어요."); setCur(null); setGrid(null); await load();
    });
  };

  if (cur) return (
    <section className={cx(card, "overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <button onClick={() => { setCur(null); setGrid(null); void load(); }} aria-label="표 목록으로" className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-white">←</button>
        <h3 className="min-w-0 flex-1 basis-36 truncate font-mono font-bold">{cur.name}</h3>
        <button disabled={!page || !grid} onClick={() => { setGrid(null); setPage(page - 1); }} className={ghost}>이전</button>
        <span className="text-sm text-muted">{page + 1}쪽</span>
        <button disabled={!grid?.more} onClick={() => { setGrid(null); setPage(page + 1); }} className={ghost}>다음</button>
        {grid?.canAdd && <button onClick={() => setOpen("new")} className={primary}>추가</button>}
      </div>
      {grid?.canAdd && !grid.keys && grid.rows.length > 0 && <p className="border-b border-line px-5 py-3 text-sm text-muted">기본 키가 없는 표라서 고치거나 지우려면 SQL 메뉴를 써야 해요.</p>}
      {grid ? <GridView g={grid} onRow={grid.keys ? (i) => setOpen(grid.keys![i]!) : undefined} /> : <Loading />}
      {grid?.canAdd && <div className="border-t border-line px-5 py-3 text-right"><button disabled={!!busy} onClick={() => void drop()} className="py-1 text-sm text-muted transition hover:text-bad disabled:opacity-40">{busy === "drop" ? "지우는 중…" : "이 표 지우기"}</button></div>}
      {grid && open && <RowEditor id={id} source={source} table={cur} cols={grid.cols} rowKey={open === "new" ? null : open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setTick((n) => n + 1); }} />}
    </section>
  );
  if (err) return <Blank title="표를 불러오지 못했어요" text={err}><button onClick={() => void load()} className={primary}>다시 시도</button></Blank>;
  if (!list) return <Loading />;
  if (!list.length) return <><Blank title="아직 표가 없어요" text="표는 회원이나 점수 같은 데이터를 줄마다 저장하는 곳이에요."><button onClick={() => setMake(true)} className={primary}>표 만들기</button><button onClick={() => void load()} className={ghost}>새로고침</button></Blank>{maker}</>;
  const shown = list.filter((x) => x.name.toLowerCase().includes(find.toLowerCase()));
  return (
    <section className={cx(card, "overflow-hidden")}>
      <div className="flex items-center gap-3 border-b border-line px-5 py-3">
        <h3 className="flex-1 font-bold">표 {list.length}개</h3>
        {list.length > 8 && <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="이름 찾기" className="w-40 rounded-full border border-white/15 bg-black/30 px-4 py-2 text-sm outline-none focus:border-accent" />}
        <button onClick={() => void load()} className={cx(ghost, "max-sm:hidden")}>새로고침</button>
        <button onClick={() => setMake(true)} className={cx(primary, "whitespace-nowrap !py-2")}>표 만들기</button>
      </div>
      {maker}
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

/** 데이터베이스가 준 오류에 쉬운 말을 붙인다 */
const why = (m: string) => {
  const t = /duplicate/i.test(m) ? "이미 있는 값이에요." : /violates not-null|cannot be null|doesn't have a default/i.test(m) ? "꼭 넣어야 하는 칸이 비어 있어요."
    : /foreign key/i.test(m) ? "다른 표와 연결된 값이라 바꿀 수 없어요." : /invalid input|incorrect|out of range|too long|truncated|cannot cast/i.test(m) ? "칸에 맞지 않는 값이에요." : "";
  return t ? `${t} (${m})` : m;
};
const field = "w-full rounded-2xl border border-white/15 bg-black/30 px-4 py-3 font-mono text-sm outline-none focus:border-accent disabled:opacity-50";

/** 한 줄 추가 · 수정 · 삭제. 바뀐 칸만 저장한다 */
function RowEditor({ id, source, table, cols, rowKey, onClose, onDone }: { id: string; source: string; table: DbTable; cols: DbColumn[]; rowKey: string[] | null; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [was, setWas] = useState<RowValues | null>(rowKey ? null : {}), [big, setBig] = useState<string[]>([]);
  const [now, setNow] = useState<RowValues>({}), [err, setErr] = useState("");
  const at = { source, table: table.name, schema: table.schema }, key = JSON.stringify(rowKey);
  useEffect(() => {
    if (key === "null") return;
    let live = true;
    post<{ values: RowValues; big: string[] }>(id, { action: "row", source, table: table.name, schema: table.schema, key: JSON.parse(key) as string[] })
      .then((r) => { if (r.sqlError) throw new Error(r.sqlError); if (live) { setWas(r.values); setBig(r.big); } }).catch((e: unknown) => { if (live) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [id, source, table.name, table.schema, key]);
  const send = (what: string, body: Record<string, unknown>, ok: string) => void run(what, async () => { setErr(""); const r = await post(id, { ...at, ...body }); if (r.sqlError) { setErr(why(r.sqlError)); return; } toast.ok(ok); onDone(); });
  // 글자 칸이 아니면 비운 것은 값이 없는 것으로 저장한다
  const isText = (c: DbColumn) => /char|text/i.test(c.type);
  const changed = Object.fromEntries(cols.filter((c) => c.name in now).map((c) => [c, now[c.name]! === "" && c.nullable && !isText(c) ? null : now[c.name]!] as const)
    .filter(([c, v]) => (rowKey ? v !== (was?.[c.name] ?? null) : v !== null && (v !== "" || (isText(c) && !c.nullable && !c.hasDefault)))).map(([c, v]) => [c.name, v]));
  const missing = rowKey ? [] : cols.filter((c) => c.editable && !c.nullable && !c.hasDefault && !(c.name in now));
  return (
    <Modal open onClose={onClose} title={rowKey ? "줄 고치기" : "줄 추가하기"}>
      {!was ? (err ? <p className="text-sm text-bad">{err}</p> : <Loading />) : (
        <form onSubmit={(e) => { e.preventDefault(); send("save", rowKey ? { action: "update", key: rowKey, values: changed } : { action: "insert", values: changed }, rowKey ? "저장했어요." : "추가했어요."); }}>
          <div className="space-y-4">
            {cols.map((c) => {
              const v = c.name in now ? now[c.name]! : was[c.name] ?? null, off = !c.editable || big.includes(c.name);
              const set = (x: string | null) => setNow({ ...now, [c.name]: x });
              const hint = off ? (c.auto ? "자동으로 정해져요" : c.editable ? "너무 커서 여기서 고칠 수 없어요" : "여기서 고칠 수 없는 종류예요") : v === null && rowKey ? "비어 있음 (NULL)" : c.hasDefault ? "비워 두면 자동으로 들어가요" : c.nullable ? "비워 둬도 돼요" : "꼭 넣어야 해요";
              return (
                <div key={c.name}>
                  <div className="mb-1.5 flex items-center gap-2 text-sm"><label htmlFor={`f-${c.name}`} className="font-mono font-bold">{c.name}</label><span className="min-w-0 flex-1 truncate text-xs text-muted">{c.type}{c.pk ? " · 기본 키" : ""}</span>
                    {rowKey && c.nullable && !off && v !== null && <button type="button" onClick={() => set(null)} className="text-xs text-muted underline-offset-4 hover:text-white hover:underline">비우기</button>}</div>
                  {/^bool/i.test(c.type) && !off
                    ? <Select value={v === null ? "" : /^t/i.test(v) ? "true" : "false"} placeholder={hint} aria-label={c.name} onChange={(e) => set(e.target.value)}><option value="true">참 (true)</option><option value="false">거짓 (false)</option></Select>
                    : /text|json|xml/i.test(c.type) || (v?.length ?? 0) > 60 || v?.includes("\n")
                      ? <textarea id={`f-${c.name}`} rows={(v?.length ?? 0) > 60 || v?.includes("\n") ? 4 : 1} disabled={off} value={v ?? ""} placeholder={hint} spellCheck={false} onChange={(e) => set(e.target.value)} className={cx(field, "resize-y")} />
                      : <input id={`f-${c.name}`} disabled={off} value={v ?? ""} placeholder={hint} autoComplete="off" spellCheck={false} onChange={(e) => set(e.target.value)} className={field} />}
                </div>
              );
            })}
          </div>
          {err && <p className="mt-4 break-words rounded-2xl border border-bad/40 bg-bad/10 p-4 text-sm" role="alert">{err}</p>}
          <div className="mt-6 flex items-center gap-2">
            {rowKey && <button type="button" disabled={!!busy} onClick={async () => { if (await ask.confirm("이 줄을 지울까요? 되돌릴 수 없어요.")) send("del", { action: "delete", key: rowKey }, "지웠어요."); }} className="rounded-full border border-bad/50 px-5 py-2.5 text-sm font-bold text-bad transition hover:bg-bad/10 disabled:opacity-40">삭제</button>}
            <button disabled={!!busy || missing.length > 0 || (!!rowKey && !Object.keys(changed).length)} className={cx(primary, "ml-auto")}>{busy === "save" ? "저장하는 중…" : rowKey ? "저장" : "추가"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** Redis 키 추가 · 글자 값 수정 */
function KeyEditor({ id, source, name, onClose, onDone }: { id: string; source: string; name: string | null; onClose: () => void; onDone: (key: string) => void }) {
  const { busy, run } = useAction();
  const [key, setKey] = useState(name ?? ""), [text, setText] = useState<string | null>(name ? null : ""), [err, setErr] = useState("");
  useEffect(() => { if (!name) return; let live = true; post<{ text: string }>(id, { action: "text", source, key: name }).then((r) => { if (r.sqlError) throw new Error(r.sqlError); if (live) setText(r.text); }).catch((e: unknown) => { if (live) setErr(e instanceof Error ? e.message : String(e)); }); return () => { live = false; }; }, [id, source, name]);
  return (
    <Modal open onClose={onClose} title={name ? "값 고치기" : "키 추가하기"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run("save", async () => { setErr(""); const r = await post(id, { action: "setKey", source, key, value: text ?? "", fresh: !name }); if (r.sqlError) { setErr(r.sqlError); return; } toast.ok(name ? "저장했어요." : "추가했어요."); onDone(key); }); }}>
        <div><label htmlFor="k-name" className="mb-1.5 block text-sm font-bold">키 이름</label><input id="k-name" value={key} disabled={!!name} onChange={(e) => setKey(e.target.value)} placeholder="user:1" autoComplete="off" spellCheck={false} className={field} /></div>
        {text !== null ? <div><label htmlFor="k-text" className="mb-1.5 block text-sm font-bold">값</label><textarea id="k-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className={cx(field, "resize-y")} /></div> : !err && <Loading />}
        {err && <p className="break-words rounded-2xl border border-bad/40 bg-bad/10 p-4 text-sm" role="alert">{err}</p>}
        <div className="flex justify-end"><button disabled={!!busy || !key || text === null} className={primary}>{busy ? "저장하는 중…" : name ? "저장" : "추가"}</button></div>
      </form>
    </Modal>
  );
}

/* ───────── Redis 데이터 ───────── */
const left = (n: number) => (n >= 172_800 ? `${Math.round(n / 86_400)}일` : n >= 3600 ? `${Math.round(n / 3600)}시간` : n >= 60 ? `${Math.round(n / 60)}분` : `${n}초`);
function Keys({ id, source }: { id: string; source: string }) {
  type K = { total: number; keys: { key: string; type: string; ttl: number }[]; more: boolean };
  const TYPE: Record<string, string> = { string: "글자", hash: "묶음", list: "목록", set: "집합", zset: "순위", stream: "스트림" };
  const [d, setD] = useState<K | null>(null), [find, setFind] = useState(""), [err, setErr] = useState("");
  const [cur, setCur] = useState<string | null>(null), [grid, setGrid] = useState<Grid | null>(null), [edit, setEdit] = useState(false);
  const { busy, run } = useAction();
  const load = useCallback(async (q: string) => { setErr(""); try { const r = await post<K>(id, { action: "keys", source, find: q }); if (r.sqlError) throw new Error(r.sqlError); setD(r); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }, [id, source]);
  useEffect(() => { void load(""); }, [load]);
  const open = async (k: string) => { setCur(k); setGrid(null); try { const r = await post<Grid>(id, { action: "key", source, key: k }); if (r.sqlError) throw new Error(r.sqlError); setGrid(r); } catch (e) { toast.err(e); setCur(null); } };
  if (cur) return (
    <section className={cx(card, "overflow-hidden")}>
      <div className="flex items-center gap-3 border-b border-line px-4 py-3"><button onClick={() => setCur(null)} aria-label="목록으로" className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-white">←</button><h3 className="min-w-0 flex-1 truncate font-mono font-bold">{cur}</h3>
        {grid && d?.keys.find((x) => x.key === cur)?.type === "string" && <button onClick={() => setEdit(true)} className={ghost}>고치기</button>}
        {grid && <button disabled={!!busy} onClick={async () => { if (await ask.confirm(`${cur} 을(를) 지울까요? 되돌릴 수 없어요.`)) void run("del", async () => { const r = await post(id, { action: "deleteKey", source, key: cur }); if (r.sqlError) throw new Error(r.sqlError); setCur(null); await load(find); }, "지웠어요."); }} className="rounded-full border border-bad/50 px-4 py-2 text-sm font-semibold text-bad hover:bg-bad/10 disabled:opacity-40">삭제</button>}
        {edit && <KeyEditor id={id} source={source} name={cur} onClose={() => setEdit(false)} onDone={(k) => { setEdit(false); void open(k); }} />}
      </div>
      {grid ? <GridView g={grid} /> : <Loading />}
    </section>
  );
  if (err) return <Blank title="데이터를 불러오지 못했어요" text={err}><button onClick={() => void load(find)} className={primary}>다시 시도</button></Blank>;
  if (!d) return <Loading />;
  return (
    <section className={cx(card, "overflow-hidden")}>
      <form className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3" onSubmit={(e) => { e.preventDefault(); void load(find); }}>
        <h3 className="mr-auto px-1 font-bold">키 {d.total.toLocaleString("ko-KR")}개</h3>
        <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="키 이름 찾기" className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/30 px-4 py-2 text-sm outline-none focus:border-accent sm:max-w-56" /><button className={ghost}>찾기</button><button type="button" onClick={() => setEdit(true)} className={primary}>추가</button>
      </form>
      {d.keys.map((x) => (
        <button key={x.key} onClick={() => void open(x.key)} className="flex w-full items-center gap-3 border-b border-line/60 px-5 py-3 text-left last:border-0 hover:bg-white/[0.04]">
          <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold">{x.key}</span>{x.ttl > 0 && <span className="text-xs text-muted">{left(x.ttl)} 뒤 삭제</span>}<span className="rounded-lg bg-white/[0.07] px-2 py-0.5 text-xs text-muted">{TYPE[x.type] ?? x.type}</span>
        </button>
      ))}
      {!d.keys.length && <p className="p-8 text-center text-sm text-muted">{find ? "찾는 키가 없어요." : "아직 저장된 데이터가 없어요."}</p>}
      {d.more && <p className="p-4 text-center text-xs text-muted">일부만 보여요. 이름으로 찾아 주세요.</p>}
      {edit && <KeyEditor id={id} source={source} name={null} onClose={() => setEdit(false)} onDone={() => { setEdit(false); void load(find); }} />}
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
