// 데이터베이스를 봇 · 앱에 연결하기: 접속 정보를 그 서버의 .env 에 바로 적는다. 비밀번호는 화면에도 AI 에게도 보이지 않는다
import { serversFor, getServerAccess, can } from "./permissions";
import { dbSource, type DbInfo } from "./dbAdmin";
import { readEnv } from "./discordBot";
import { parseEnv, setEnv } from "./envFile";
import { ops, type ServerRow } from "./serverOps";
import { logActivity } from "./activity";

const enc = encodeURIComponent;
export function dbEnv(i: Pick<DbInfo, "kind" | "host" | "port" | "user" | "password" | "database">): Record<string, string> {
  if (i.kind === "redis") return { REDIS_URL: `redis://:${enc(i.password)}@${i.host}:${i.port}`, REDIS_HOST: i.host, REDIS_PORT: String(i.port), REDIS_PASSWORD: i.password };
  return { DATABASE_URL: `${i.kind}://${enc(i.user)}:${enc(i.password)}@${i.host}:${i.port}/${enc(i.database)}`, DB_HOST: i.host, DB_PORT: String(i.port), DB_USER: i.user, DB_PASSWORD: i.password, DB_NAME: i.database };
}

/** 이 사람이 고를 수 있는 서버. 직원이어도 남의 서버는 나오지 않는다 */
export const myServers = async (userId: string) => (await serversFor(userId)).filter((x) => x.status === "ACTIVE").map((x) => ({ id: x.id, name: x.name, category: x.category }));

async function access(id: string, userId: string, perm: "settings" | "files.write") {
  const a = await getServerAccess(id, { id: userId, role: "USER" });
  if (!a || !can(a.role, perm)) throw new Error("그 서버를 고칠 권한이 없어요.");
  return a.server;
}

export async function saveDbEnv(target: ServerRow, values: Record<string, string>, replace: boolean) {
  const text = await readEnv(target), cur = parseEnv(text);
  const clash = Object.keys(values).filter((k) => cur.get(k) && cur.get(k) !== values[k]);
  if (clash.length && !replace) throw new Error(`${target.name}에 이미 다른 데이터베이스가 연결되어 있어요 (${clash.join(", ")}). 바꾸려면 다시 확인해 주세요.`);
  await ops.files.write(target, "/.env", setEnv(text, values));
}

export async function linkDb(dbId: string, targetId: string, userId: string, replace = false) {
  const [d, target] = [await access(dbId, userId, "settings"), await access(targetId, userId, "files.write")];
  if (target.category !== "DISCORD_BOT" && target.category !== "TELEGRAM_BOT" && target.category !== "APP") throw new Error("봇이나 앱 서버에만 연결할 수 있어요.");
  const { info } = await dbSource(d, "self");
  if (!info.ready) throw new Error("데이터베이스 접속 정보를 먼저 만들어야 해요.");
  const values = dbEnv(info);
  await saveDbEnv(target, values, replace);
  await logActivity({ serverId: target.id, userId, action: "database.linked", meta: { from: d.id } });
  return { connected: target.name, database: d.name, envNames: Object.keys(values), next: "봇 코드가 이 이름을 읽으면 되고, 봇을 다시 켜야 적용됩니다." };
}
