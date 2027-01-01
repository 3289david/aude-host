// 관리형 데이터베이스: 접속 정보를 찾고(없으면 만들고) 비밀번호를 바꾼다.
// source: "self" 는 데이터베이스 서버 자신, 그 밖은 서버 안에서 만든 MySQL 의 id
import { randomInt } from "node:crypto";
import { db, t, eq } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { ptero, pteroClient } from "./pterodactyl";
import { serverEndpoint, defaultAddress } from "./domains";
import { features } from "./mcExtras";
import { encrypt, decrypt } from "./security";
import { logActivity } from "./activity";
import { runSql, SqlError, type DbConn, type DbKind } from "./dbClient";

export type DbInfo = { kind: DbKind; ready: boolean; running: boolean; host: string; port: number; user: string; password: string; database: string; canRotate: boolean; /** 설치 파일에 적힌 기본 비밀번호를 그대로 쓰는 중 */ weak: boolean };
export const dbKind = (v?: string | null): DbKind | null => (/^(mysql|mariadb)$/i.test(v ?? "") ? "mysql" : /^postgres(ql)?$/i.test(v ?? "") ? "postgresql" : /^(redis|valkey|keydb)$/i.test(v ?? "") ? "redis" : null);
// 시작 명령에 그대로 들어가서 글자와 숫자만. 템플릿이 20자까지만 받는다
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
export const newPass = () => Array.from({ length: 20 }, () => ABC[randomInt(ABC.length)]).join("");
const PASS = /PASS(WORD)?$/i;
/** 데이터베이스를 만들 때: 템플릿의 기본 비밀번호는 누구나 알 수 있어서 서버마다 새로 정한다 */
export function freshPasswords(env: Record<string, string>) { for (const k of Object.keys(env)) if (PASS.test(k)) env[k] = newPass(); }
const KNOWN = new Set(["Pl3453Ch4n63M3!", "P@55w0rd", "P13a5e_Ch4nge", "password", "postgres", "redis", "root", "admin", "changeme"]);
const cleanHost = (a: string) => a.replace(/^https?:\/\//, "").replace(/:\d+$/, "");

/** 이 데이터베이스에 붙을 수 있는 주소들과 포트 */
export async function dbAddress(s: ServerRow) {
  const [ep, address] = await Promise.all([serverEndpoint(s), defaultAddress(s)]);
  return { hosts: [ep.ip, ...(address ? [cleanHost(address)] : [])], port: ep.port };
}

async function vars(s: ServerRow) {
  // 손님 화면에 숨긴 변수(PostgreSQL 비밀번호)도 있어서 관리자 쪽 값으로 읽는다
  const env = (await ptero.getServer(s.pteroServerId!)).container.environment;
  const get = (re: RegExp) => { const k = Object.keys(env).find((x) => re.test(x)); return k ? { name: k, value: String(env[k] ?? "") } : null; };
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
    return { info: { ...base, ready: true, running: true, canRotate: true, weak: false }, conn: base };
  }
  if (s.category !== "DATABASE") throw new Error("데이터베이스 서버가 아니에요.");
  const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }) : null, kind = dbKind(egg?.variant);
  if (!kind) throw new Error("이 데이터베이스는 화면에서 관리할 수 없어요. 콘솔을 써 주세요.");
  const [ep, address, v, state] = await Promise.all([serverEndpoint(s), defaultAddress(s), vars(s), ops.resources(s).then((r) => r.state).catch(() => "unknown")]);
  const mine = s.features.dbAccess;
  const def = kind !== "mysql" && v.pass && egg?.pteroEggId ? (await ptero.getEgg(egg.pteroNestId, egg.pteroEggId).catch(() => null))?.relationships?.variables?.data.find((x) => x.attributes.env_variable === v.pass!.name)?.attributes.default_value : null;
  const base = kind === "mysql"
    ? { user: mine?.user ?? "", password: mine ? decrypt(mine.pass) : "", database: mine?.database ?? "" }
    : { user: v.user?.value || (kind === "postgresql" ? "postgres" : ""), password: v.pass?.value ?? "", database: kind === "postgresql" ? v.database?.value || "postgres" : "" };
  return {
    info: { kind, ...base, host: address ? cleanHost(address) : ep.ip, port: ep.port, ready: kind !== "mysql" || !!mine, running: state === "running", canRotate: kind === "mysql" ? !!mine : !!v.pass, weak: kind !== "mysql" && !!v.pass && (!v.pass.value || v.pass.value === def || KNOWN.has(v.pass.value)) },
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
  // 콘솔에 친 글자는 콘솔을 보는 사람에게도 보인다. 연결한 뒤 보이지 않는 곳에서 비밀번호를 한 번 더 바꾼다
  const secret = newPass();
  try { await runSql({ kind: "mysql", host: ep.ip, port: ep.port, user, password: pass, database }, `ALTER USER '${user}'@'%' IDENTIFIED BY '${secret}'`); }
  catch { throw new Error("계정을 만들었지만 연결되지 않았어요. 서버가 완전히 켜진 뒤 다시 눌러 주세요."); }
  await save(s, { user, database, pass: encrypt(secret) });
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
    try {
      await runSql(conn, `ALTER USER '${conn.user.replace(/['\\]/g, "")}'@'%' IDENTIFIED BY '${pass}'`);
      await save(s, { user: conn.user, database: conn.database, pass: encrypt(pass) });
    } catch (e) {
      // 재설치하거나 직접 바꿔서 지금 비밀번호로 못 들어가면 콘솔로 계정을 다시 맞춘다
      if (!(e instanceof SqlError)) throw e;
      await prepareMysql(s, actorId);
    }
  } else {
    const v = await vars(s);
    // PostgreSQL 은 안에서 먼저 바꾸고 시작 변수도 맞춘다. Redis 는 시작할 때 비밀번호를 읽는다
    if (info.kind === "postgresql") await runSql(conn, `ALTER ROLE "${conn.user.replace(/"/g, '""')}" WITH PASSWORD '${pass}'`); else restart = info.running;
    const p = await ptero.getServer(s.pteroServerId!);
    try { await ptero.updateStartup(p.id, { startup: p.container.startup_command, environment: { ...p.container.environment, [v.pass!.name]: pass }, egg: p.egg, image: p.container.image, skip_scripts: true }); }
    catch (e) {
      // 저장하지 못했으면 안에서 바꾼 것도 되돌린다. 아니면 아무도 비밀번호를 모르게 된다
      if (info.kind === "postgresql") await runSql({ ...conn, password: pass }, `ALTER ROLE "${conn.user.replace(/"/g, '""')}" WITH PASSWORD '${conn.password.replace(/'/g, "''")}'`);
      throw e;
    }
  }
  await logActivity({ serverId: s.id, userId: actorId, action: "database.rotate" });
  return { restart };
}

/** 설치 화면의 마지막: 켜진 데이터베이스에 접속 계정을 만들고 정말 연결되는지 본다. 아직 안 켜졌으면 false */
export async function finishDbSetup(s: ServerRow, actorId: string): Promise<boolean> {
  const { info, conn } = await dbSource(s, "self");
  if (!info.running) return false;
  if (info.kind === "mysql" && !info.ready) { await prepareMysql(s, actorId); return true; }
  await runSql(conn, info.kind === "redis" ? "PING" : "select 1");
  if (info.weak && (await rotatePassword(s, "self", actorId)).restart) await ops.power(s, "restart");
  return true;
}
