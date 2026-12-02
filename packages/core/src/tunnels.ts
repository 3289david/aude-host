// Aude Link: 터널링 플랫폼 (내 PC 의 어떤 프로그램이든 주소 하나로 연다)
// 사용자 PC 에서 도는 서버를, PC 에 깔린 작은 프로그램(aude-tunnel)이 우리 중계 서버(apps/tunnel)로 이어 준다.
// 친구들은 중계 서버 주소로 접속하고, 중계 서버가 그 연결을 PC 로 넘긴다. 공유기 포트 열기 필요 없음.
import { createHash, randomBytes } from "node:crypto";
import { db, t, eq, and, asc, desc, count, sql, lt, gt } from "@aude/db";
import { cloudflare, subdomainBases } from "./cloudflare";
import { changePoints } from "./points";
import { logActivity } from "./activity";

export type TunnelKind = "http" | "java" | "bedrock" | "tcp" | "udp";
export const TUNNEL_KINDS: Record<TunnelKind, { name: string; port: number; udp: boolean }> = {
  http: { name: "웹사이트", port: 3000, udp: false },
  java: { name: "마인크래프트 자바", port: 25565, udp: false },
  bedrock: { name: "마인크래프트 베드락", port: 19132, udp: true },
  tcp: { name: "TCP (게임 · 웹 · 봇)", port: 8080, udp: false },
  udp: { name: "UDP (게임 · 음성)", port: 7777, udp: true },
};

/** 계정당 터널 수 (남용 방지용 안전선. 플랜 차이는 없다) */
const MAX_TUNNELS = Number(process.env.TUNNEL_MAX_PER_USER ?? 100);
/** 프로의 "동시 접속 무제한" 도 서버 보호를 위해 이 선은 넘지 않는다 */
export const TUNNEL_HARD_PLAYERS = 1000;

/**
 * 무료 / 프로 플랜. 숫자는 중계 서버가 실제로 지킨다.
 * players · speedKBps 가 0 이면 제한 없음.
 */
export const TUNNEL_PLANS = {
  FREE: {
    id: "FREE", name: "무료", priceKrw: 0, players: 100, speedKBps: 2048, kinds: ["http", "java", "tcp"] as TunnelKind[],
    customName: false, joinLog: false, ipBlock: false, ddos: false,
    features: ["터널 무제한", "https 웹 주소", "동시 접속 100명", "웹 관리창"],
  },
  PRO: {
    id: "PRO", name: "프로", priceKrw: Number(process.env.TUNNEL_PRO_KRW ?? 5000), players: 0, speedKBps: 0, kinds: ["http", "java", "bedrock", "tcp", "udp"] as TunnelKind[],
    customName: true, joinLog: true, ipBlock: true, ddos: true,
    features: ["DDoS 보호", "모든 포트 · UDP · 베드락", "속도 · 접속 무제한", "주소 이름 · 차단"],
  },
} as const;
export type TunnelPlan = (typeof TUNNEL_PLANS)[keyof typeof TUNNEL_PLANS];
export const TUNNEL_PRO_DAYS = 30;

const PORT_MIN = Number(process.env.TUNNEL_PORT_MIN ?? 30000);
const PORT_MAX = Number(process.env.TUNNEL_PORT_MAX ?? 39999);
/** 친구들이 접속하는 중계 서버 주소 */
export const tunnelHost = () => process.env.TUNNEL_HOST ?? "tunnel.aude.kr";
/** 베드락은 이 주소로 (같은 중계 서버를 가리킨다) */
export const tunnelBedrockHost = () => process.env.TUNNEL_BEDROCK_HOST ?? "bedrock.aude.kr";
/** PC 프로그램이 붙는 중계 서버 주소 */
export const tunnelRelay = () => process.env.TUNNEL_RELAY ?? `${tunnelHost()}:7700`;
const tunnelIp = () => process.env.TUNNEL_IP ?? "";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const newToken = () => `audt_${randomBytes(24).toString("base64url")}`;
type Row = typeof t.tunnels.$inferSelect;

export function planOf(u: { tunnelProUntil: Date | null } | null | undefined): TunnelPlan {
  return u?.tunnelProUntil && u.tunnelProUntil > new Date() ? TUNNEL_PLANS.PRO : TUNNEL_PLANS.FREE;
}

/** 호스팅 유료 요금제(사양 · 유료 서버)를 쓰는 중이면 Aude Link 프로가 무료 */
export async function hasPaidHosting(userId: string) {
  const now = new Date();
  const pool = await db.query.resourcePools.findFirst({ where: and(eq(t.resourcePools.ownerId, userId), gt(t.resourcePools.expiresAt, now)), columns: { id: true } });
  if (pool) return true;
  const [srv] = await db.select({ id: t.servers.id }).from(t.servers).innerJoin(t.plans, eq(t.plans.id, t.servers.planId))
    .where(and(eq(t.servers.ownerId, userId), gt(t.servers.expiresAt, now), eq(t.plans.isFree, false))).limit(1);
  return !!srv;
}

/** 지금 플랜: 직접 산 프로 → 호스팅 유료 요금제 → 무료 */
export async function planFor(userId: string, u?: { tunnelProUntil: Date | null } | null) {
  if (planOf(u) === TUNNEL_PLANS.PRO) return TUNNEL_PLANS.PRO;
  return (await hasPaidHosting(userId)) ? TUNNEL_PLANS.PRO : TUNNEL_PLANS.FREE;
}

/** 친구에게 알려줄 주소 */
export function tunnelAddress(x: Pick<Row, "kind" | "publicPort" | "subdomain">) {
  if (x.subdomain && x.kind === "http") return `https://${x.subdomain}`;
  if (x.subdomain && x.kind === "java") return x.subdomain;
  return `${x.kind === "bedrock" ? tunnelBedrockHost() : tunnelHost()}:${x.publicPort}`;
}
export const tunnelOnline = (x: Pick<Row, "lastSeenAt">) => !!x.lastSeenAt && Date.now() - x.lastSeenAt.getTime() < 90_000;

/** 지금 플랜에서 쓸 수 있는 터널 (프로가 끝나면 베드락은 쉬게 된다) */
const usable = (x: Pick<Row, "kind">, plan: TunnelPlan) => plan.kinds.includes(x.kind as TunnelKind);

export async function listTunnels(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true, points: true } });
  const plan = await planFor(userId, u);
  const viaHosting = plan === TUNNEL_PLANS.PRO && planOf(u) !== TUNNEL_PLANS.PRO;
  const list = await db.select().from(t.tunnels).where(eq(t.tunnels.userId, userId)).orderBy(asc(t.tunnels.createdAt));
  return {
    plan, viaHosting, proUntil: u?.tunnelProUntil ?? null, points: u?.points ?? 0, relay: tunnelRelay(), host: tunnelHost(), bases: subdomainBases(),
    tunnels: list.map((x) => ({
      id: x.id, name: x.name, kind: x.kind, localPort: x.localPort, publicPort: x.publicPort, subdomain: x.subdomain,
      address: tunnelAddress(x), online: tunnelOnline(x), usable: usable(x, plan), bytesTotal: x.bytesTotal, createdAt: x.createdAt,
      blockedIps: plan.ipBlock ? x.blockedIps : [],
    })),
  };
}

async function freePort() {
  for (let i = 0; i < 40; i++) {
    const p = PORT_MIN + Math.floor(Math.random() * (PORT_MAX - PORT_MIN + 1));
    if (!(await db.query.tunnels.findFirst({ where: eq(t.tunnels.publicPort, p), columns: { id: true } }))) return p;
  }
  throw new Error("남은 주소가 없어요. 잠시 뒤 다시 시도해 주세요.");
}

export async function createTunnel(userId: string, input: { name: string; kind: TunnelKind; localPort?: number }) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true } });
  const plan = await planFor(userId, u);
  if (!plan.kinds.includes(input.kind)) throw new Error(`${TUNNEL_KINDS[input.kind].name}: 프로 플랜에서 쓸 수 있어요.`);
  const [n] = await db.select({ n: count() }).from(t.tunnels).where(eq(t.tunnels.userId, userId));
  if ((n?.n ?? 0) >= MAX_TUNNELS) throw new Error("너무 많이 만들었어요. 안 쓰는 것을 지운 뒤 다시 만들어 주세요.");
  const token = newToken();
  let [row] = await db.insert(t.tunnels).values({
    userId, name: input.name.trim(), kind: input.kind, localPort: input.localPort ?? TUNNEL_KINDS[input.kind].port,
    publicPort: await freePort(), tokenHash: hash(token),
  }).returning();
  // 자바 · 웹은 처음부터 포트 없는 짧은 주소 (이름은 자동). 프로는 나중에 원하는 이름으로 바꿀 수 있다
  if ((input.kind === "java" || input.kind === "http") && tunnelIp()) {
    for (let i = 0; i < 5; i++) {
      const name = `${input.kind === "http" ? "web" : "play"}-${randomBytes(3).toString("hex")}`;
      try { await attachSubdomain(row!, name); row = (await db.query.tunnels.findFirst({ where: eq(t.tunnels.id, row!.id) }))!; break; }
      catch (e) { if (!/이미 쓰고/.test((e as Error).message)) break; }
    }
  }
  await logActivity({ userId, action: "tunnel.created", meta: { tunnelId: row!.id, kind: input.kind } });
  return { tunnel: row!, token };
}

async function own(userId: string, id: string) {
  const x = await db.query.tunnels.findFirst({ where: and(eq(t.tunnels.id, id), eq(t.tunnels.userId, userId)) });
  if (!x) throw new Error("찾을 수 없어요.");
  return x;
}

export async function updateTunnel(userId: string, id: string, input: { name?: string; localPort?: number }) {
  await own(userId, id);
  const set: Partial<Row> = {};
  if (input.name) set.name = input.name.trim();
  if (input.localPort) set.localPort = input.localPort;
  await db.update(t.tunnels).set(set).where(eq(t.tunnels.id, id));
}

/** 키를 새로 만든다. 예전 키로 연결된 프로그램은 다음 연결부터 막힌다 */
export async function resetTunnelToken(userId: string, id: string) {
  await own(userId, id);
  const token = newToken();
  await db.update(t.tunnels).set({ tokenHash: hash(token) }).where(eq(t.tunnels.id, id));
  return token;
}

async function dropDns(x: Row) {
  for (const r of x.cfRecordIds ?? []) await cloudflare.deleteRecord(r).catch(() => undefined);
}

export async function deleteTunnel(userId: string, id: string) {
  const x = await own(userId, id);
  await dropDns(x);
  await db.delete(t.tunnels).where(eq(t.tunnels.id, id));
  await logActivity({ userId, action: "tunnel.deleted", meta: { tunnelId: id } });
}

const SUB_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;

async function attachSubdomain(x: Row, name: string, baseArg?: string) {
  const base = baseArg && subdomainBases().includes(baseArg) ? baseArg : subdomainBases()[0]!;
  if (!SUB_RE.test(name)) throw new Error("영문 소문자 · 숫자 · - 로 3~32자.");
  const host = `${name}.${base}`;
  if (await db.query.tunnels.findFirst({ where: eq(t.tunnels.subdomain, host), columns: { id: true } })) throw new Error("이미 쓰고 있는 주소예요.");
  if (await db.query.domains.findFirst({ where: eq(t.domains.hostname, host), columns: { id: true } })) throw new Error("이미 쓰고 있는 주소예요.");
  if (!tunnelIp()) throw new Error("짧은 주소를 준비 중이에요. 잠시 뒤 다시 시도해 주세요.");
  // 웹: Cloudflare 가 앞에서 https 를 받고 중계 서버(80)로 넘긴다. 게임: A + SRV 로 포트 없이
  const ids = x.kind === "http"
    ? [(await cloudflare.createRecord({ type: "A", name: host, content: tunnelIp(), proxied: true }, base)).id]
    : await cloudflare.createGameSubdomain(name, tunnelIp(), x.publicPort, base);
  await dropDns(x);
  await db.update(t.tunnels).set({ subdomain: host, cfRecordIds: ids }).where(eq(t.tunnels.id, x.id));
  return host;
}

/** 프로: 짧은 주소 이름을 원하는 대로 (예: myworld.krl.kr). 마인크래프트 자바 · 웹사이트 */
export async function setTunnelSubdomain(userId: string, id: string, sub: string, baseArg?: string) {
  const x = await own(userId, id);
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true } });
  if (!(await planFor(userId, u)).customName) throw new Error("주소 이름 바꾸기는 프로 플랜에서 쓸 수 있어요.");
  if (x.kind !== "java" && x.kind !== "http") throw new Error("짧은 주소는 마인크래프트 자바 · 웹사이트에서 쓸 수 있어요.");
  return attachSubdomain(x, sub.trim().toLowerCase(), baseArg);
}

const IP_RE = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]+$/i;

/** 프로: 막을 IP 목록 */
export async function setTunnelBlocked(userId: string, id: string, ips: string[]) {
  await own(userId, id);
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true } });
  if (!(await planFor(userId, u)).ipBlock) throw new Error("차단은 프로 플랜에서 쓸 수 있어요.");
  const clean = [...new Set(ips.map((x) => x.trim()).filter(Boolean))].slice(0, 500);
  if (clean.some((x) => !IP_RE.test(x))) throw new Error("IP 주소 형식이 아니에요.");
  await db.update(t.tunnels).set({ blockedIps: clean }).where(eq(t.tunnels.id, id));
  return clean;
}

/** 프로: 최근 접속 기록 */
export async function tunnelJoinLog(userId: string, id: string) {
  await own(userId, id);
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true } });
  if (!(await planFor(userId, u)).joinLog) throw new Error("접속 기록은 프로 플랜에서 볼 수 있어요.");
  return db.select({ ip: t.tunnelJoins.ip, blocked: t.tunnelJoins.blocked, at: t.tunnelJoins.createdAt }).from(t.tunnelJoins)
    .where(eq(t.tunnelJoins.tunnelId, id)).orderBy(desc(t.tunnelJoins.createdAt)).limit(100);
}

/** 프로 30일: 포인트로 결제. 이미 프로면 남은 기간에 이어 붙인다 */
export async function buyTunnelPro(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true } });
  const from = u?.tunnelProUntil && u.tunnelProUntil > new Date() ? u.tunnelProUntil : new Date();
  const until = new Date(from.getTime() + TUNNEL_PRO_DAYS * 86_400_000);
  await changePoints(userId, -TUNNEL_PLANS.PRO.priceKrw, "tunnel_pro", `${userId}:${until.toISOString()}`);
  await db.update(t.users).set({ tunnelProUntil: until }).where(eq(t.users.id, userId));
  await logActivity({ userId, action: "tunnel.pro", meta: { until } });
  return until;
}

/** 중계 서버용: 키로 터널을 찾고, 지금 플랜의 한도를 돌려준다 */
export async function authTunnel(token: string) {
  const x = await db.query.tunnels.findFirst({ where: eq(t.tunnels.tokenHash, hash(token)) });
  if (!x) return { error: "키가 맞지 않아요. 대시보드에서 키를 다시 복사해 주세요." } as const;
  const u = await db.query.users.findFirst({ where: eq(t.users.id, x.userId), columns: { tunnelProUntil: true, banned: true } });
  if (u?.banned) return { error: "이용이 정지된 계정이에요." } as const;
  const plan = await planFor(x.userId, u);
  if (!usable(x, plan)) return { error: `${TUNNEL_KINDS[x.kind as TunnelKind]?.name ?? "이 종류"}는 프로 플랜에서 쓸 수 있어요.` } as const;
  return {
    tunnel: x, plan, address: tunnelAddress(x), udp: TUNNEL_KINDS[x.kind as TunnelKind]?.udp ?? false,
    webHost: x.kind === "http" ? x.subdomain : null,
    maxPlayers: plan.players || TUNNEL_HARD_PLAYERS, blocked: plan.ipBlock ? x.blockedIps : [], joinLog: plan.joinLog, ddos: plan.ddos,
  } as const;
}

export const tunnelTokenHash = hash;

/** 중계 서버용: 연결된 터널들의 지금 차단 목록 (대시보드에서 바꾼 것 반영) */
export async function tunnelBlockLists(ids: string[]) {
  const out = new Map<string, string[]>();
  for (const id of ids) {
    const x = await db.query.tunnels.findFirst({ where: eq(t.tunnels.id, id), columns: { blockedIps: true, userId: true } });
    if (!x) continue;
    const u = await db.query.users.findFirst({ where: eq(t.users.id, x.userId), columns: { tunnelProUntil: true } });
    out.set(id, (await planFor(x.userId, u)).ipBlock ? x.blockedIps : []);
  }
  return out;
}

/** 중계 서버용: 접속 기록 남기기 (7일 지난 건 지운다) */
export async function recordJoins(rows: { tunnelId: string; ip: string; blocked: boolean }[]) {
  if (rows.length) await db.insert(t.tunnelJoins).values(rows);
  await db.delete(t.tunnelJoins).where(lt(t.tunnelJoins.createdAt, new Date(Date.now() - 7 * 86_400_000)));
}

/** 중계 서버용: 접속 상태 · 쓴 양 기록 */
export async function touchTunnels(rows: { id: string; bytes: number }[]) {
  const now = new Date();
  for (const r of rows) {
    await db.update(t.tunnels).set({ lastSeenAt: now, bytesTotal: sqlAdd(r.bytes) }).where(eq(t.tunnels.id, r.id));
  }
}
const sqlAdd = (n: number) => sql`${t.tunnels.bytesTotal} + ${Math.max(0, Math.round(n))}`;

// ── 웹 관리창 (모든 플랜): 중계 서버가 PC 프로그램과 주고받는다
async function relayApi<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const base = process.env.TUNNEL_API ?? "http://127.0.0.1:7701";
  const r = await fetch(`${base}${path}`, {
    method: init?.method ?? "GET",
    headers: { "x-tunnel-secret": process.env.TUNNEL_API_SECRET ?? "", ...(init?.body ? { "content-type": "application/json" } : {}) },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!r || !r.ok) throw new Error("관리창에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.");
  return r.json() as Promise<T>;
}

export type TunnelConsole = {
  connected: boolean;
  status?: { server: boolean; players: string[] | null; log: boolean; rcon: boolean; managed?: boolean } | null;
  lines?: { n: number; line: string }[]; last?: number;
};

export async function tunnelConsole(userId: string, id: string, after: number) {
  await own(userId, id);
  return relayApi<TunnelConsole>(`/tunnels/${id}/console?after=${Math.max(0, Math.floor(after))}`);
}

export async function tunnelCommand(userId: string, id: string, command: string) {
  await own(userId, id);
  const r = await relayApi<{ out?: string; error?: string }>(`/tunnels/${id}/command`, { method: "POST", body: { command } });
  if (r.error) throw new Error(r.error);
  await logActivity({ userId, action: "tunnel.command", meta: { tunnelId: id, command: command.slice(0, 200) } });
  return r.out ?? "";
}

/** 중계 서버용: 앱에서 "내 PC 의 어느 포트로 보낼지" 바꿨을 때 저장 */
export async function setTunnelLocalPortByToken(token: string, port: number) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  const r = await db.update(t.tunnels).set({ localPort: port }).where(eq(t.tunnels.tokenHash, hash(token))).returning({ id: t.tunnels.id });
  return r.length > 0;
}

/** 웹 관리창 작업: 앱이 내 PC 의 서버 폴더에서 한다 (파일 · 백업 · 플러그인 · 설정 · 전원) */
export const TUNNEL_RPC_OPS = new Set([
  "files.list", "files.read", "files.write", "files.delete", "files.mkdir", "files.rename",
  "props.get", "props.set",
  "backups.list", "backups.create", "backups.delete", "backups.restore",
  "plugins.list", "plugins.install", "plugins.remove",
  "power.start", "power.stop", "power.restart", "power.kill",
]);

export async function tunnelRpc<T = unknown>(userId: string, id: string, op: string, args: Record<string, unknown> = {}) {
  await own(userId, id);
  if (!TUNNEL_RPC_OPS.has(op)) throw new Error("지원하지 않는 작업이에요.");
  const r = await relayApi<{ result?: T; error?: string }>(`/tunnels/${id}/rpc`, { method: "POST", body: { op, args } });
  if (r.error) throw new Error(r.error);
  if (/^(files\.(write|delete|rename|mkdir)|backups\.(create|delete|restore)|plugins\.(install|remove)|power\.|props\.set)/.test(op))
    await logActivity({ userId, action: `tunnel.${op}`, meta: { tunnelId: id } });
  return r.result as T;
}

/** 플러그인 설치: Modrinth 에서 맞는 버전을 찾아 앱이 직접 받게 한다 */
export async function tunnelInstallPlugin(userId: string, id: string, projectId: string) {
  const { modrinth } = await import("./minecraft");
  const list = await modrinth.versions(projectId, "paper").catch(() => []);
  const v = list[0] ?? (await modrinth.versions(projectId, "spigot").catch(() => []))[0] ?? (await modrinth.versions(projectId, "bukkit").catch(() => []))[0];
  const f = v?.files.find((x) => x.primary) ?? v?.files[0];
  if (!f) throw new Error("설치할 수 있는 파일을 찾지 못했어요.");
  return tunnelRpc(userId, id, "plugins.install", { url: f.url, filename: f.filename });
}
