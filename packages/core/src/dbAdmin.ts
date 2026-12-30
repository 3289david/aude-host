// 관리형 데이터베이스: 접속 정보를 찾고(없으면 만들고) 비밀번호를 바꾼다.
// source: "self" 는 데이터베이스 서버 자신, 그 밖은 서버 안에서 만든 MySQL 의 id
import { randomBytes } from "node:crypto";
import { db, t, eq } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { pteroClient } from "./pterodactyl";
import { serverEndpoint, defaultAddress } from "./domains";
import { features } from "./mcExtras";
import { encrypt, decrypt } from "./security";
import { logActivity } from "./activity";
import { runSql, type DbConn, type DbKind } from "./dbClient";

export type DbInfo = { kind: DbKind; ready: boolean; running: boolean; host: string; port: number; user: string; password: string; database: string; canRotate: boolean };
const KIND = (v?: string | null): DbKind | null => (/^(mysql|mariadb)$/i.test(v ?? "") ? "mysql" : /^postgres(ql)?$/i.test(v ?? "") ? "postgresql" : /^(redis|valkey|keydb)$/i.test(v ?? "") ? "redis" : null);
const newPass = () => randomBytes(18).toString("base64url");
const cleanHost = (a: string) => a.replace(/^https?:\/\//, "").replace(/:\d+$/, "");

async function vars(s: ServerRow) {
  const st = await pteroClient.startup(s.pteroIdentifier!);
  const get = (re: RegExp) => { const v = st.variables.find((x) => re.test(x.env_variable)); return v ? { name: v.env_variable, value: v.server_value || v.default_value || "", editable: v.is_editable } : null; };
  return { pass: get(/^(PG|POSTGRES_?|REDIS_?|SERVER_|DB_?|MYSQL_?)?PASS(WORD)?$/i), user: get(/^(PG|POSTGRES_?|DB_?|MYSQL_?)USER(NAME)?$/i), database: get(/^(PG|POSTGRES_?|DB_?|MYSQL_?)(DATABASE|DB|NAME)$/i) };
}

/** 접속 정보 두 벌: 손님에게 보여 줄 것(info)과 우리가 붙을 것(conn) */
export async function dbSource(s: ServerRow, source: string): Promise<{ info: DbInfo; conn: DbConn }> {
  if (s.backend !== "PTERODACTYL") throw new Error("이 서버에서는 쓸 수 없어요.");
  if (!s.pteroIdentifier) throw new Error("서버를 준비하는 중이에요.");
  if (source !== "self") {
    const d = (await pteroClient.listDatabases(s.pteroIdentifier)).find((x) => x.id === source);
    if (!d) throw new Error("데이터베이스를 찾을 수 없어요.");
    const base = { kind: "mysql" as const, host: d.host.address, port: d.host.port, user: d.username, password: d.relationships?.password?.attributes.password ?? "", database: d.name };
    return { info: { ...base, ready: true, running: true, canRotate: true }, conn: base };
  }
  if (s.category !== "DATABASE") throw new Error("데이터베이스 서버가 아니에요.");
  const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }) : null, kind = KIND(egg?.variant);
  if (!kind) throw new Error("이 데이터베이스는 화면에서 관리할 수 없어요. 콘솔을 써 주세요.");
  const [ep, address, v, state] = await Promise.all([serverEndpoint(s), defaultAddress(s), vars(s), ops.resources(s).then((r) => r.state).catch(() => "unknown")]);
  const mine = s.features.dbAccess;
  const base = kind === "mysql"
    ? { user: mine?.user ?? "", password: mine ? decrypt(mine.pass) : "", database: mine?.database ?? "" }
    : { user: v.user?.value || (kind === "postgresql" ? "postgres" : ""), password: v.pass?.value ?? "", database: kind === "postgresql" ? v.database?.value || "postgres" : "" };
  return {
    info: { kind, ...base, host: address ? cleanHost(address) : ep.ip, port: ep.port, ready: kind !== "mysql" || !!mine, running: state === "running", canRotate: kind === "mysql" ? !!mine : !!v.pass?.editable },
    conn: { kind, ...base, host: ep.ip, port: ep.port },
  };
}

/** MySQL 은 처음에 밖에서 쓸 계정이 없다: 콘솔(root)로 데이터베이스와 계정을 만든다 */
export async function prepareMysql(s: ServerRow, actorId: string) {
  const { info } = await dbSource(s, "self");
  if (info.kind !== "mysql") throw new Error("이미 접속 정보가 있어요.");
  if (!info.running) throw new Error("서버를 켠 뒤에 만들 수 있어요.");
  const user = "audest", database = "main", pass = newPass();
  // 예전에 만든 계정이 남아 있어도 새 비밀번호로 맞춘다
  for (const q of [`CREATE DATABASE IF NOT EXISTS \`${database}\`;`, `CREATE USER IF NOT EXISTS '${user}'@'%' IDENTIFIED BY '${pass}';`, `ALTER USER '${user}'@'%' IDENTIFIED BY '${pass}';`, `GRANT ALL PRIVILEGES ON *.* TO '${user}'@'%' WITH GRANT OPTION;`, "FLUSH PRIVILEGES;"]) await ops.command(s, q);
  await new Promise((r) => setTimeout(r, 1500));
  const ep = await serverEndpoint(s);
  try { await runSql({ kind: "mysql", host: ep.ip, port: ep.port, user, password: pass, database }, "select 1"); }
  catch { throw new Error("계정을 만들었지만 연결되지 않았어요. 서버가 완전히 켜진 뒤 다시 눌러 주세요."); }
  await save(s, { user, database, pass: encrypt(pass) });
  await logActivity({ serverId: s.id, userId: actorId, action: "database.access_created" });
}
async function save(s: ServerRow, dbAccess: { user: string; database: string; pass: string }) {
  await db.update(t.servers).set({ features: { ...(await features(s.id)), dbAccess } }).where(eq(t.servers.id, s.id));
}

/** 비밀번호 새로 만들기. 다시 켜야 적용되면 restart: true */
export async function rotatePassword(s: ServerRow, source: string, actorId: string): Promise<{ restart: boolean }> {
  const { info, conn } = await dbSource(s, source);
  if (!info.canRotate) throw new Error("이 데이터베이스는 비밀번호를 바꿀 수 없어요.");
  const pass = newPass();
  let restart = false;
  if (source !== "self") await pteroClient.rotateDatabase(s.pteroIdentifier!, source);
  else if (info.kind === "mysql") {
    await runSql(conn, `ALTER USER '${conn.user.replace(/['\\]/g, "")}'@'%' IDENTIFIED BY '${pass}'`);
    await save(s, { user: conn.user, database: conn.database, pass: encrypt(pass) });
  } else {
    const v = await vars(s);
    // PostgreSQL 은 안에서 먼저 바꾸고 시작 변수도 맞춘다. Redis 는 시작할 때 비밀번호를 읽는다
    if (info.kind === "postgresql") await runSql(conn, `ALTER ROLE "${conn.user.replace(/"/g, '""')}" WITH PASSWORD '${pass}'`); else restart = info.running;
    await pteroClient.setVariable(s.pteroIdentifier!, v.pass!.name, pass);
  }
  await logActivity({ serverId: s.id, userId: actorId, action: "database.rotate" });
  return { restart };
}
