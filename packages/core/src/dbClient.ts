// 손님 데이터베이스에 붙어서 표 · 행을 보고 SQL 을 실행한다 (PostgreSQL · MySQL · Redis).
// 접속 주소와 계정은 우리가 정한 것만 쓴다 (손님이 적은 주소로는 연결하지 않는다).
import net from "node:net";
import postgres from "postgres";
import mysql from "mysql2";

export type DbKind = "mysql" | "postgresql" | "redis";
export type DbConn = { kind: DbKind; host: string; port: number; user: string; password: string; database: string };
export type Grid = { columns: string[]; rows: (string | null)[][]; more: boolean; info: string | null };

const LIMIT = 200, CELL = 500, CONNECT_MS = 5000, RUN_MS = 10_000;
/** SQL 이 틀렸을 때: 데이터베이스가 알려 준 원문을 그대로 보여 준다 */
export class SqlError extends Error {}
export class DbDown extends Error { constructor() { super("데이터베이스에 연결하지 못했어요. 켜져 있는지 확인해 주세요."); } }

export function cell(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = v instanceof Date ? v.toISOString() : Buffer.isBuffer(v) || v instanceof Uint8Array ? `(바이너리 ${v.length}바이트)` : typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > CELL ? `${s.slice(0, CELL)}…` : s;
}
const down = (e: unknown) => /ECONN|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|CONNECT_TIMEOUT|CONNECTION_(CLOSED|ENDED|DESTROYED)|PROTOCOL_CONNECTION_LOST/.test(`${(e as { code?: string }).code ?? ""}`);
const fail = (e: unknown): never => { if (e instanceof SqlError || e instanceof DbDown) throw e; throw down(e) ? new DbDown() : new SqlError(e instanceof Error ? e.message : String(e)); };

// ───────── PostgreSQL ─────────
async function pg<T>(c: DbConn, fn: (q: postgres.Sql) => Promise<T>): Promise<T> {
  const q = postgres({ host: c.host, port: c.port, user: c.user, password: c.password, database: c.database, max: 1, connect_timeout: CONNECT_MS / 1000, idle_timeout: 1, max_lifetime: 30, prepare: false, ssl: false, onnotice: () => undefined, connection: { application_name: "audest", statement_timeout: RUN_MS } });
  try { return await fn(q); } catch (e) { return fail(e); } finally { await q.end({ timeout: 1 }).catch(() => undefined); }
}
type PgResult = unknown[][] & { columns?: { name: string }[]; command?: string; count?: number };
const READ = /^\s*(?:--[^\n]*\n\s*)*(select|table|values|show|explain|with)\b/i, WRITE = /\b(insert|update|delete|merge)\b/i;

async function pgRun(q: postgres.Sql, text: string): Promise<Grid> {
  const one = !/;\s*\S/.test(text.trim());
  if (one && READ.test(text) && !(/^\s*with\b/i.test(text) && WRITE.test(text))) {
    // 큰 표도 앞부분만 받는다
    let columns: string[] = [], rows: unknown[][] = [];
    for await (const part of q.unsafe(text.replace(/;\s*$/, "")).values().cursor(LIMIT + 1)) {
      const r = part as unknown as PgResult;
      columns = r.columns?.map((x) => x.name) ?? []; rows = [...r]; break;
    }
    return { columns, rows: rows.slice(0, LIMIT).map((r) => r.map(cell)), more: rows.length > LIMIT, info: null };
  }
  const res = await q.unsafe(text) as unknown as Record<string, unknown>[] & { command?: string; count?: number; columns?: { name: string }[] };
  const last = (res.command === undefined && Array.isArray(res[res.length - 1]) ? res[res.length - 1] : res) as unknown as Record<string, unknown>[] & { command?: string; count?: number; columns?: { name: string }[] };
  const columns = last.columns?.map((x) => x.name) ?? [];
  return { columns, rows: last.slice(0, LIMIT).map((r) => columns.map((k) => cell(r[k]))), more: last.length > LIMIT, info: done(last.command, last.count) };
}
function done(command?: string, count?: number | null) {
  const c = command?.split(" ")[0]?.toUpperCase();
  if (c === "INSERT") return `${count ?? 0}줄을 넣었어요.`;
  if (c === "UPDATE") return `${count ?? 0}줄을 바꿨어요.`;
  if (c === "DELETE") return `${count ?? 0}줄을 지웠어요.`;
  return "실행했어요.";
}

// ───────── MySQL ─────────
function my<T>(c: DbConn, fn: (q: mysql.Connection) => Promise<T>): Promise<T> {
  // LOCAL_FILES 를 꺼서 상대 서버가 이쪽 파일을 달라고 할 수 없게 한다. 한 번에 한 문장만 실행한다
  const q = mysql.createConnection({ host: c.host, port: c.port, user: c.user, password: c.password, database: c.database || undefined, connectTimeout: CONNECT_MS, flags: ["-LOCAL_FILES"], dateStrings: true, supportBigNumbers: true, bigNumberStrings: true, rowsAsArray: true, charset: "utf8mb4" });
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DbDown()), CONNECT_MS + RUN_MS + 2000);
    q.on("error", reject);
    q.connect((e) => {
      if (e) { reject(/ER_/.test(e.code ?? "") ? e : new DbDown()); return; }
      fn(q).then(resolve, reject);
    });
    timer.unref?.();
  }).catch(fail).finally(() => q.destroy());
}
function myRun(q: mysql.Connection, sql: string, values?: unknown[]): Promise<Grid> {
  return new Promise((resolve, reject) => {
    let columns: string[] = [], end = false;
    const rows: unknown[][] = [], finish = (g: Grid) => { if (!end) { end = true; resolve(g); } };
    const run = q.query({ sql, values, timeout: RUN_MS, rowsAsArray: true });
    run.on("error", (e: Error) => { if (!end) { end = true; reject((e as { code?: string }).code === "PROTOCOL_SEQUENCE_TIMEOUT" ? new SqlError("10초 안에 끝나지 않아서 멈췄어요.") : e); } });
    run.on("fields", (f: { name: string }[] | undefined) => { columns = f?.map((x) => x.name) ?? []; });
    run.on("result", (r: unknown) => {
      if (Array.isArray(r)) { rows.push(r); if (rows.length > LIMIT) finish({ columns, rows: rows.slice(0, LIMIT).map((x) => x.map(cell)), more: true, info: null }); }
      else finish({ columns: [], rows: [], more: false, info: done(/^\s*(\w+)/.exec(sql)?.[1], (r as { affectedRows?: number }).affectedRows) });
    });
    run.on("end", () => finish({ columns, rows: rows.map((x) => x.map(cell)), more: false, info: null }));
  });
}

// ───────── Redis (필요한 만큼만 직접 말한다) ─────────
type Reply = string | number | null | Error | Reply[];
function parseReply(b: Buffer, i: number): [Reply, number] | null {
  const e = b.indexOf("\r\n", i);
  if (e < 0) return null;
  const head = b.toString("utf8", i + 1, e), t = String.fromCharCode(b[i]!), n = e + 2;
  if (t === "+") return [head, n];
  if (t === "-") return [new Error(head), n];
  if (t === ":") return [Number(head), n];
  const len = Number(head);
  if (len < 0) return [null, n];
  if (t === "$") return b.length < n + len + 2 ? null : [b.toString("utf8", n, n + len), n + len + 2];
  const out: Reply[] = [];
  let at = n;
  for (let k = 0; k < len; k++) { const r = parseReply(b, at); if (!r) return null; out.push(r[0]); at = r[1]; }
  return [out, at];
}
async function rd<T>(c: DbConn, fn: (send: (...a: string[]) => Promise<Reply>) => Promise<T>): Promise<T> {
  const sock = net.connect({ host: c.host, port: c.port });
  sock.setTimeout(RUN_MS);
  let buf = Buffer.alloc(0), dead: Error | null = null;
  const wait: { ok: (r: Reply) => void; no: (e: Error) => void }[] = [];
  const kill = (e: Error) => { dead ??= e; wait.splice(0).forEach((w) => w.no(e)); sock.destroy(); };
  sock.on("error", () => kill(new DbDown())); sock.on("timeout", () => kill(new DbDown())); sock.on("close", () => kill(new DbDown()));
  sock.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    if (buf.length > 8_000_000) return kill(new SqlError("결과가 너무 커서 보여 줄 수 없어요."));
    for (let r = parseReply(buf, 0); r && wait.length; r = parseReply(buf, 0)) { buf = buf.subarray(r[1]); wait.shift()!.ok(r[0]); if (!buf.length) break; }
  });
  const send = (...a: string[]) => new Promise<Reply>((ok, no) => {
    if (dead) return no(dead);
    wait.push({ ok: (r) => (r instanceof Error ? no(new SqlError(r.message)) : ok(r)), no });
    sock.write(`*${a.length}\r\n${a.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join("")}`);
  });
  try {
    if (c.password) await send(...(c.user && c.user !== "default" ? ["AUTH", c.user, c.password] : ["AUTH", c.password]));
    return await fn(send);
  } catch (e) { return fail(e); } finally { dead ??= new DbDown(); sock.destroy(); }
}
/** 따옴표를 아는 명령어 나누기: SET a "b c" */
export const splitArgs = (x: string) => [...x.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g)].map((m) => m[1]?.replace(/\\(.)/g, "$1") ?? m[2] ?? m[3]!);
const show = (r: Reply): string | null => (r === null ? null : Array.isArray(r) ? r.map((x) => show(x) ?? "(없음)").join("\n") : r instanceof Error ? r.message : String(r));
const BLOCKING = /^(subscribe|psubscribe|ssubscribe|monitor|sync|psync|blpop|brpop|blmove|bzpopmin|bzpopmax|brpoplpush|xread|xreadgroup|wait|debug|shutdown)$/i;

// ───────── 밖에서 쓰는 것 ─────────
export type DbTable = { name: string; schema: string | null; rows: number | null; bytes: number | null };

export async function listTables(c: DbConn): Promise<DbTable[]> {
  if (c.kind === "postgresql") return pg(c, async (q) => (await q<{ name: string; schema: string; rows: string; bytes: string }[]>`
    select c.relname as name, n.nspname as schema, greatest(c.reltuples, 0)::bigint::text as rows, pg_total_relation_size(c.oid)::text as bytes
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p', 'v', 'm') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'
    order by n.nspname <> 'public', 2, 1 limit 500`).map((x) => ({ name: x.name, schema: x.schema, rows: Number(x.rows), bytes: Number(x.bytes) })));
  if (c.kind === "mysql") return my(c, async (q) => (await myRun(q, "select table_name, table_rows, data_length + index_length from information_schema.tables where table_schema = database() order by table_name")).rows.map((r) => ({ name: r[0]!, schema: null, rows: r[1] === null ? null : Number(r[1]), bytes: r[2] === null ? null : Number(r[2]) })));
  return [];
}

/** 표 내용 50줄씩. 이름은 실제로 있는 표인지 확인한 뒤 따옴표로 감싼다 */
export async function readTable(c: DbConn, name: string, schema: string | null, page: number): Promise<Grid> {
  const size = 50, off = Math.max(0, Math.min(page, 100_000)) * size;
  const cut = (g: Grid): Grid => ({ ...g, rows: g.rows.slice(0, size), more: g.rows.length > size });
  if (c.kind === "postgresql") return pg(c, async (q) => cut(await pgRun(q, `select * from "${(schema ?? "public").replace(/"/g, '""')}"."${name.replace(/"/g, '""')}" limit ${size + 1} offset ${off}`)));
  return my(c, async (q) => cut(await myRun(q, `select * from \`${name.replace(/`/g, "``")}\` limit ${size + 1} offset ${off}`)));
}

export async function runSql(c: DbConn, text: string): Promise<Grid> {
  if (c.kind === "postgresql") return pg(c, (q) => pgRun(q, text));
  if (c.kind === "mysql") return my(c, (q) => myRun(q, text.trim().replace(/;\s*$/, "")));
  const args = splitArgs(text.trim());
  if (!args.length) throw new SqlError("명령어를 적어 주세요.");
  if (BLOCKING.test(args[0]!)) throw new SqlError("이 화면에서는 쓸 수 없는 명령어예요.");
  return rd(c, async (send) => {
    const r = await send(...args), list = Array.isArray(r) ? r : [r];
    return { columns: ["결과"], rows: list.slice(0, LIMIT).map((x) => [cell(show(x))]), more: list.length > LIMIT, info: list.length ? null : "결과가 없어요." };
  });
}

export async function listKeys(c: DbConn, find: string): Promise<{ total: number; keys: { key: string; type: string; ttl: number }[]; more: boolean }> {
  return rd(c, async (send) => {
    const total = Number(await send("DBSIZE")), match = find ? `*${find.replace(/[\\*?[\]]/g, "\\$&")}*` : "*", found = new Set<string>();
    let cur = "0", turns = 0;
    do { const r = (await send("SCAN", cur, "MATCH", match, "COUNT", "500")) as [string, string[]]; cur = r[0]; r[1].forEach((k) => found.add(k)); } while (cur !== "0" && found.size <= LIMIT && ++turns < 40);
    const keys = [...found].sort().slice(0, LIMIT);
    return { total, more: found.size > LIMIT || cur !== "0", keys: await Promise.all(keys.map(async (key) => { const [type, ttl] = await Promise.all([send("TYPE", key), send("TTL", key)]); return { key, type: String(type), ttl: Number(ttl) }; })) };
  });
}
export async function readKey(c: DbConn, key: string): Promise<Grid> {
  return rd(c, async (send) => {
    const type = String(await send("TYPE", key));
    const pairs = (r: Reply) => { const a = r as string[]; return Array.from({ length: a.length / 2 }, (_, i) => [cell(a[i * 2]), cell(a[i * 2 + 1])]); };
    if (type === "string") return { columns: ["값"], rows: [[cell(await send("GET", key))]], more: false, info: null };
    if (type === "hash") { const r = (await send("HSCAN", key, "0", "COUNT", "200")) as [string, string[]]; return { columns: ["이름", "값"], rows: pairs(r[1]).slice(0, LIMIT), more: r[0] !== "0", info: null }; }
    if (type === "list") return { columns: ["값"], rows: ((await send("LRANGE", key, "0", "199")) as string[]).map((x) => [cell(x)]), more: Number(await send("LLEN", key)) > LIMIT, info: null };
    if (type === "set") { const r = (await send("SSCAN", key, "0", "COUNT", "200")) as [string, string[]]; return { columns: ["값"], rows: r[1].slice(0, LIMIT).map((x) => [cell(x)]), more: r[0] !== "0", info: null }; }
    if (type === "zset") return { columns: ["값", "점수"], rows: pairs(await send("ZRANGE", key, "0", "199", "WITHSCORES")), more: Number(await send("ZCARD", key)) > LIMIT, info: null };
    return { columns: [], rows: [], more: false, info: type === "none" ? "이미 지워진 키예요." : `${type} 종류는 여기서 볼 수 없어요.` };
  });
}
