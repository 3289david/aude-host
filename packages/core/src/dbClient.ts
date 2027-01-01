// 손님 데이터베이스에 붙어서 표 · 행을 보고 SQL 을 실행한다 (PostgreSQL · MySQL · Redis).
// 접속 주소와 계정은 우리가 정한 것만 쓴다 (손님이 적은 주소로는 연결하지 않는다).
import net from "node:net";
import postgres from "postgres";
import mysql from "mysql2";

export type DbKind = "mysql" | "postgresql" | "redis";
export type DbConn = { kind: DbKind; host: string; port: number; user: string; password: string; database: string };
export type Grid = { columns: string[]; rows: (string | null)[][]; more: boolean; info: string | null };

const LIMIT = 200, CELL = 500, CONNECT_MS = 5000, RUN_MS = 10_000;
/** 한 번에 받는 양과 시간의 끝. 손님 데이터베이스가 아주 큰 값을 보내도 우리 서버가 멈추지 않게 한다 */
const MAX_BYTES = 32_000_000, TOTAL_MS = CONNECT_MS + RUN_MS + 2000;
const tooBig = () => new SqlError("결과가 너무 커서 보여 줄 수 없어요."), tooSlow = () => new SqlError("10초 안에 끝나지 않아서 멈췄어요.");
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
  let stop: (e: Error) => void = () => undefined, sock: net.Socket | null = null;
  const stopped = new Promise<never>((_, no) => { stop = no; }), timer = setTimeout(() => stop(tooSlow()), TOTAL_MS);
  const socket = () => new Promise<net.Socket>((ok, no) => {
    const s = sock = net.connect({ host: c.host, port: c.port }), t = setTimeout(() => { s.destroy(); no(new DbDown()); }, CONNECT_MS);
    let got = 0;
    s.once("connect", () => { clearTimeout(t); ok(s); });
    s.on("error", () => { clearTimeout(t); no(new DbDown()); stop(new DbDown()); });
    s.on("data", (d: Buffer) => { if ((got += d.length) > MAX_BYTES) { stop(tooBig()); s.destroy(); } });
  });
  const q = postgres({ host: c.host, port: c.port, user: c.user, password: c.password, database: c.database, max: 1, connect_timeout: CONNECT_MS / 1000, idle_timeout: 1, max_lifetime: 30, prepare: false, ssl: false, onnotice: () => undefined, connection: { application_name: "audest", statement_timeout: RUN_MS }, socket } as postgres.Options<Record<string, never>>) as unknown as postgres.Sql;
  try { return await Promise.race([fn(q), stopped]); } catch (e) { return fail(e); } finally { clearTimeout(timer); (sock as net.Socket | null)?.destroy(); await q.end({ timeout: 1 }).catch(() => undefined); }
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
  // 말없이 끊으면 손님 콘솔에 "Aborted connection" 경고가 쌓인다. 끝났다고 알리고, 1초 안에 안 닫히면 끊는다
  const bye = () => { const t = setTimeout(() => q.destroy(), 1000); (q as unknown as { stream: net.Socket }).stream.once("close", () => clearTimeout(t)); q.end(); };
  let done2 = () => {};
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(tooSlow()), TOTAL_MS);
    let got = 0;
    (q as unknown as { stream: net.Socket }).stream.on("data", (d: Buffer) => { if ((got += d.length) > MAX_BYTES) { reject(tooBig()); q.destroy(); } });
    q.on("error", reject);
    q.connect((e) => {
      if (e) { reject(/ER_/.test(e.code ?? "") ? e : new DbDown()); return; }
      fn(q).then(resolve, reject);
    });
    done2 = () => clearTimeout(timer);
  }).then((v) => { bye(); return v; }, (e) => { if (e instanceof SqlError || e instanceof DbDown || down(e)) q.destroy(); else bye(); return fail(e); }).finally(() => done2());
}
function myRun(q: mysql.Connection, sql: string, values?: unknown[]): Promise<Grid> {
  return new Promise((resolve, reject) => {
    let columns: string[] = [], end = false;
    const rows: unknown[][] = [], finish = (g: Grid) => { if (!end) { end = true; resolve(g); } };
    const run = q.query({ sql, values, timeout: RUN_MS, rowsAsArray: true });
    run.on("error", (e: Error) => { if (!end) { end = true; reject((e as { code?: string }).code === "PROTOCOL_SEQUENCE_TIMEOUT" ? tooSlow() : e); } });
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
function parseReply(b: Buffer, i: number, depth = 0): [Reply, number] | null {
  if (depth > 32) throw tooBig();
  const e = b.indexOf("\r\n", i);
  if (e < 0) return null;
  const head = b.toString("utf8", i + 1, e), t = String.fromCharCode(b[i]!), n = e + 2;
  if (t === "+") return [head, n];
  if (t === "-") return [new Error(head), n];
  if (t === ":") return [Number(head), n];
  const len = Number(head);
  if (!Number.isInteger(len) || (t !== "$" && t !== "*")) throw new DbDown();
  if (len < 0) return [null, n];
  if (t === "$") return b.length < n + len + 2 ? null : [b.toString("utf8", n, n + len), n + len + 2];
  const out: Reply[] = [];
  let at = n;
  for (let k = 0; k < len; k++) { const r = parseReply(b, at, depth + 1); if (!r) return null; out.push(r[0]); at = r[1]; }
  return [out, at];
}
async function rd<T>(c: DbConn, fn: (send: (...a: string[]) => Promise<Reply>) => Promise<T>): Promise<T> {
  const sock = net.connect({ host: c.host, port: c.port });
  sock.setTimeout(RUN_MS);
  const timer = setTimeout(() => kill(tooSlow()), TOTAL_MS);
  let buf = Buffer.alloc(0), dead: Error | null = null;
  const wait: { ok: (r: Reply) => void; no: (e: Error) => void }[] = [];
  const kill = (e: Error) => { dead ??= e; wait.splice(0).forEach((w) => w.no(e)); sock.destroy(); };
  sock.on("error", () => kill(new DbDown())); sock.on("timeout", () => kill(new DbDown())); sock.on("close", () => kill(new DbDown()));
  sock.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    if (buf.length > 8_000_000) return kill(tooBig());
    try { for (let r = parseReply(buf, 0); r && wait.length; r = parseReply(buf, 0)) { buf = buf.subarray(r[1]); wait.shift()!.ok(r[0]); if (!buf.length) break; } } catch (e) { kill(e as Error); }
  });
  const send = (...a: string[]) => new Promise<Reply>((ok, no) => {
    if (dead) return no(dead);
    wait.push({ ok: (r) => (r instanceof Error ? no(new SqlError(r.message)) : ok(r)), no });
    sock.write(`*${a.length}\r\n${a.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join("")}`);
  });
  try {
    if (c.password) await send(...(c.user && c.user !== "default" ? ["AUTH", c.user, c.password] : ["AUTH", c.password]));
    return await fn(send);
  } catch (e) { return fail(e); } finally { clearTimeout(timer); dead ??= new DbDown(); sock.destroy(); }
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

/** 표의 칸. editable: 화면에서 값을 적을 수 있는 종류 */
export type DbColumn = { name: string; type: string; nullable: boolean; hasDefault: boolean; auto: boolean; pk: boolean; editable: boolean; /** 길이를 뺀 종류. 길이까지 넣어 바꾸면 넘치는 글자가 말없이 잘린다 */ cast?: string };
export type TablePage = Grid & { cols: DbColumn[]; /** 줄마다 기본 키 값 (cols 의 pk 순서). 없으면 고칠 수 없는 표 */ keys: string[][] | null; canAdd: boolean };
export type RowValues = Record<string, string | null>;
const pgId = (x: string) => `"${x.replace(/"/g, '""')}"`, myId = (x: string) => `\`${x.replace(/`/g, "``")}\``;
const pgTable = (name: string, schema: string | null) => `${pgId(schema ?? "public")}.${pgId(name)}`;
const FULL = 100_000;

async function pgCols(q: postgres.Sql, name: string, schema: string | null): Promise<{ cols: DbColumn[]; base: boolean }> {
  const r = await q<{ name: string; type: string; cast: string; notnull: boolean; def: boolean; auto: boolean; pk: boolean; kind: string }[]>`
    select a.attname as name, format_type(a.atttypid, a.atttypmod) as type, format_type(a.atttypid, -1) as cast, a.attnotnull as notnull, (a.atthasdef or a.attidentity <> '') as def,
      (a.attidentity = 'a' or a.attgenerated <> '') as auto, coalesce(a.attnum = any(i.indkey), false) as pk, c.relkind::text as kind
    from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid left join pg_index i on i.indrelid = c.oid and i.indisprimary
    where n.nspname = ${schema ?? "public"} and c.relname = ${name} and a.attnum > 0 and not a.attisdropped order by a.attnum`;
  if (!r.length) throw new SqlError("표를 찾을 수 없어요.");
  return { base: ["r", "p"].includes(r[0]!.kind), cols: r.map((x) => ({ name: x.name, type: x.type, nullable: !x.notnull, hasDefault: x.def, auto: x.auto, pk: x.pk, cast: x.cast, editable: !x.auto && x.type !== "bytea" })) };
}
async function myCols(q: mysql.Connection, name: string): Promise<{ cols: DbColumn[]; base: boolean }> {
  const r = (await myRun(q, "select c.column_name, c.column_type, c.is_nullable, c.column_default, c.extra, c.column_key, t.table_type from information_schema.columns c join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name where c.table_schema = database() and c.table_name = ? order by c.ordinal_position", [name])).rows;
  if (!r.length) throw new SqlError("표를 찾을 수 없어요.");
  return { base: r[0]![6] === "BASE TABLE", cols: r.map((x) => {
    const type = x[1]!, extra = x[4] ?? "", auto = /\b(VIRTUAL|STORED|PERSISTENT) GENERATED\b/i.test(extra);
    return { name: x[0]!, type, nullable: x[2] === "YES", hasDefault: (x[3] !== null && x[3] !== "NULL") || /auto_increment|DEFAULT_GENERATED/i.test(extra), auto, pk: x[5] === "PRI", editable: !auto && !/blob|binary|^bit|geometry|point|polygon|linestring/i.test(type) };
  }) };
}
const keyed = (t: { cols: DbColumn[]; base: boolean }) => { const pk = t.cols.filter((x) => x.pk); return t.base && pk.length > 0 && pk.every((x) => x.editable || x.auto) ? pk : null; };
/** 정수 키는 숫자로 비교한다. 글자로 비교하면 아주 큰 번호가 서로 같다고 나올 수 있다 */
const myKey = (c: DbColumn, v: string) => {
  if (!/int/i.test(c.type)) return mysql.escape(v);
  if (!/^-?\d+$/.test(v)) throw gone(); // MySQL 은 "1abc" 도 1 로 읽어서 다른 줄이 지워질 수 있다
  return v;
};
const pgWhere = (pk: DbColumn[], from: number) => pk.map((c, i) => `${pgId(c.name)} = $${from + i}::text::${c.cast}`).join(" and ");
const myWhere = (pk: DbColumn[], key: string[]) => pk.map((c, i) => `${myId(c.name)} = ${myKey(c, key[i]!)}`).join(" and ");

/** 표 내용 50줄씩. 이름은 실제로 있는 표인지 확인한 뒤 따옴표로 감싼다. 고친 줄이 자리를 옮기지 않게 기본 키 순서로 */
export async function readTable(c: DbConn, name: string, schema: string | null, page: number): Promise<TablePage> {
  const size = 50, off = Math.max(0, Math.min(page, 100_000)) * size;
  const pack = (t: { cols: DbColumn[]; base: boolean }, rows: unknown[][], pk: DbColumn[] | null): TablePage => {
    const at = pk?.map((x) => t.cols.indexOf(x));
    const keep = rows.slice(0, size);
    return { columns: t.cols.map((x) => x.name), rows: keep.map((r) => r.map(cell)), more: rows.length > size, info: null, cols: t.cols, canAdd: t.base, keys: at ? keep.map((r) => at.map((i) => String(r[i]))) : null };
  };
  if (c.kind === "postgresql") return pg(c, async (q) => {
    const t = await pgCols(q, name, schema), pk = keyed(t);
    // 기본 키는 통째로, 나머지는 보여 줄 만큼만 받는다
    const list = t.cols.map((x) => (x.type === "bytea" ? `case when ${pgId(x.name)} is null then null else '(바이너리 ' || length(${pgId(x.name)}) || '바이트)' end` : x.pk ? `${pgId(x.name)}::text` : `left(${pgId(x.name)}::text, ${CELL + 1})`));
    const rows = [...await q.unsafe(`select ${list.join(", ")} from ${pgTable(name, schema)}${pk ? ` order by ${pk.map((x) => `${pgTable(name, schema)}.${pgId(x.name)}`).join(", ")}` : ""} limit ${size + 1} offset ${off}`).values()] as unknown[][];
    return pack(t, rows, pk);
  });
  return my(c, async (q) => {
    const t = await myCols(q, name), pk = keyed(t);
    const list = t.cols.map((x) => (x.pk ? myId(x.name) : /blob|binary/i.test(x.type) ? `concat('(바이너리 ', length(${myId(x.name)}), '바이트)')` : /char|text|json/i.test(x.type) ? `left(${myId(x.name)}, ${CELL + 1})` : myId(x.name)));
    const rows = await myRows(q, `select ${list.join(", ")} from ${myId(name)}${pk ? ` order by ${pk.map((x) => myId(x.name)).join(", ")}` : ""} limit ${size + 1} offset ${off}`);
    return pack(t, rows, pk);
  });
}
const myRows = (q: mysql.Connection, sql: string) => new Promise<unknown[][]>((ok, no) => q.query({ sql, timeout: RUN_MS, rowsAsArray: true }, (e, r) => (e ? no(e) : ok(r as unknown as unknown[][]))));
const myExec = (q: mysql.Connection, sql: string) => new Promise<number>((ok, no) => q.query({ sql, timeout: RUN_MS }, (e, r) => (e ? no(e) : ok((r as unknown as { affectedRows: number }).affectedRows))));
const gone = () => new SqlError("이미 지워졌거나 바뀐 줄이에요. 새로고침해 주세요.");
const plainValue = (v: unknown): string | null => (v === null || v === undefined ? null : typeof v === "object" ? JSON.stringify(v) : String(v));

/** 한 줄을 자르지 않고. 너무 큰 칸은 big 에 넣어서 고치지 못하게 한다 */
export async function readRow(c: DbConn, name: string, schema: string | null, key: string[]): Promise<{ values: RowValues; big: string[] }> {
  const pack = (cols: DbColumn[], r: unknown[] | undefined) => {
    if (!r) throw gone();
    const values: RowValues = {}, big: string[] = [];
    cols.forEach((x, i) => { const v = plainValue(r[i]); if (v !== null && v.length > FULL) { big.push(x.name); values[x.name] = v.slice(0, CELL); } else values[x.name] = v; });
    return { values, big };
  };
  const need = (t: { cols: DbColumn[]; base: boolean }) => { const pk = keyed(t); if (!pk || pk.length !== key.length) throw new SqlError("이 표는 여기서 고칠 수 없어요."); return pk; };
  if (c.kind === "postgresql") return pg(c, async (q) => {
    const t = await pgCols(q, name, schema), pk = need(t), cols = t.cols.filter((x) => x.type !== "bytea");
    const r = await q.unsafe(`select ${cols.map((x) => `left(${pgId(x.name)}::text, ${FULL + 1})`).join(", ")} from ${pgTable(name, schema)} where ${pgWhere(pk, 1)}`, key).values();
    return pack(cols, r[0] as unknown[] | undefined);
  });
  return my(c, async (q) => {
    const t = await myCols(q, name), pk = need(t), cols = t.cols.filter((x) => x.editable || x.pk);
    return pack(cols, (await myRows(q, `select ${cols.map((x) => myId(x.name)).join(", ")} from ${myId(name)} where ${myWhere(pk, key)} limit 1`))[0]);
  });
}

/** 한 줄 추가 · 수정 · 삭제. key 가 없으면 추가, values 가 없으면 삭제. 정확히 한 줄이 아니면 되돌린다 */
export async function writeRow(c: DbConn, name: string, schema: string | null, key: string[] | null, values: RowValues | null): Promise<void> {
  const plan = (t: { cols: DbColumn[]; base: boolean }) => {
    if (!t.base) throw new SqlError("이 표는 여기서 고칠 수 없어요.");
    const pk = key ? keyed(t) : [];
    if (!pk || pk.length !== (key?.length ?? 0)) throw new SqlError("이 표는 여기서 고칠 수 없어요.");
    const set = Object.entries(values ?? {}).map(([k, v]) => { const col = t.cols.find((x) => x.name === k); if (!col?.editable) throw new SqlError(`${k} 칸은 여기서 고칠 수 없어요.`); return { col, v }; });
    if (key && values && !set.length) throw new SqlError("바뀐 내용이 없어요.");
    return { pk, set };
  };
  if (c.kind === "postgresql") return pg(c, async (q) => {
    const { pk, set } = plan(await pgCols(q, name, schema)), T = pgTable(name, schema);
    const args = [...set.map((x) => x.v), ...(key ?? [])], val = set.map((x, i) => `$${i + 1}::text::${x.col.cast}`), where = pgWhere(pk, set.length + 1);
    const text = !key ? (set.length ? `insert into ${T} (${set.map((x) => pgId(x.col.name)).join(", ")}) values (${val.join(", ")})` : `insert into ${T} default values`)
      : values ? `update ${T} set ${set.map((x, i) => `${pgId(x.col.name)} = ${val[i]}`).join(", ")} where ${where}` : `delete from ${T} where ${where}`;
    await q.begin(async (tx) => { const r = await tx.unsafe(text, args); if (key && r.count !== 1) throw gone(); });
  });
  return my(c, async (q) => {
    const { pk, set } = plan(await myCols(q, name)), T = myId(name), esc = (v: string | null) => (v === null ? "NULL" : mysql.escape(v));
    const text = !key ? `insert into ${T} (${set.map((x) => myId(x.col.name)).join(", ")}) values (${set.map((x) => esc(x.v)).join(", ")})`
      : values ? `update ${T} set ${set.map((x) => `${myId(x.col.name)} = ${esc(x.v)}`).join(", ")} where ${myWhere(pk, key)} limit 1` : `delete from ${T} where ${myWhere(pk, key)} limit 1`;
    if ((await myExec(q, text)) !== 1 && key) throw gone();
  });
}

/** Redis: 글자 값 넣기(남은 시간은 그대로) · 키 지우기. fresh 면 이미 있는 이름은 덮어쓰지 않는다 */
export async function writeKey(c: DbConn, key: string, value: string | null, fresh = false): Promise<void> {
  await rd(c, async (send) => {
    if (value === null) { if (Number(await send("DEL", key)) !== 1) throw new SqlError("이미 지워진 키예요."); return; }
    if (fresh) { if ((await send("SET", key, value, "NX")) === null) throw new SqlError("같은 이름의 키가 이미 있어요."); return; }
    const ttl = Number(await send("PTTL", key));
    if (ttl === -2) throw new SqlError("이미 지워진 키예요.");
    await send("SET", key, value, ...(ttl > 0 ? ["PX", String(ttl)] : []));
  });
}
/** Redis 글자 값 전체 (목록 화면은 앞부분만 보여 준다) */
export async function readText(c: DbConn, key: string): Promise<string> {
  return rd(c, async (send) => {
    const v = await send("GET", key);
    if (v === null) throw new SqlError("이미 지워진 키예요.");
    if (String(v).length > FULL) throw new SqlError("값이 너무 커서 여기서 고칠 수 없어요.");
    return String(v);
  });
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
