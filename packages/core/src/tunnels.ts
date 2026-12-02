// 내 PC 서버 열기 (터널)
// 사용자 PC 에서 도는 서버를, PC 에 깔린 작은 프로그램(aude-tunnel)이 우리 중계 서버(apps/tunnel)로 이어 준다.
// 친구들은 중계 서버 주소로 접속하고, 중계 서버가 그 연결을 PC 로 넘긴다. 공유기 포트 열기 필요 없음.
import { createHash, randomBytes } from "node:crypto";
import { db, t, eq, and, asc, count, sql } from "@aude/db";
import { cloudflare, subdomainBases } from "./cloudflare";
import { changePoints } from "./points";
import { logActivity } from "./activity";

export type TunnelKind = "java" | "bedrock" | "tcp";
export const TUNNEL_KINDS: Record<TunnelKind, { name: string; port: number; udp: boolean }> = {
  java: { name: "마인크래프트 자바", port: 25565, udp: false },
  bedrock: { name: "마인크래프트 베드락", port: 19132, udp: true },
  tcp: { name: "그 밖의 게임 · 프로그램", port: 7777, udp: false },
};

/** 무료 / 프로 플랜. 숫자는 중계 서버가 실제로 지킨다 */
export const TUNNEL_PLANS = {
  FREE: { id: "FREE", name: "무료", priceKrw: 0, tunnels: 1, players: 10, speedKBps: 512, kinds: ["java", "tcp"] as TunnelKind[], shortAddress: false },
  PRO: { id: "PRO", name: "프로", priceKrw: Number(process.env.TUNNEL_PRO_KRW ?? 5000), tunnels: 3, players: 100, speedKBps: 0, kinds: ["java", "bedrock", "tcp"] as TunnelKind[], shortAddress: true },
} as const;
export type TunnelPlan = (typeof TUNNEL_PLANS)[keyof typeof TUNNEL_PLANS];
export const TUNNEL_PRO_DAYS = 30;

const PORT_MIN = Number(process.env.TUNNEL_PORT_MIN ?? 30000);
const PORT_MAX = Number(process.env.TUNNEL_PORT_MAX ?? 39999);
/** 친구들이 접속하는 중계 서버 주소 */
export const tunnelHost = () => process.env.TUNNEL_HOST ?? "tunnel.krl.kr";
/** PC 프로그램이 붙는 중계 서버 주소 */
export const tunnelRelay = () => process.env.TUNNEL_RELAY ?? `${tunnelHost()}:7700`;
const tunnelIp = () => process.env.TUNNEL_IP ?? "";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const newToken = () => `audt_${randomBytes(24).toString("base64url")}`;
type Row = typeof t.tunnels.$inferSelect;

export function planOf(u: { tunnelProUntil: Date | null } | null | undefined): TunnelPlan {
  return u?.tunnelProUntil && u.tunnelProUntil > new Date() ? TUNNEL_PLANS.PRO : TUNNEL_PLANS.FREE;
}

/** 친구에게 알려줄 주소 */
export function tunnelAddress(x: Pick<Row, "kind" | "publicPort" | "subdomain">, plan: TunnelPlan) {
  if (x.subdomain && plan.shortAddress && x.kind === "java") return x.subdomain;
  return `${tunnelHost()}:${x.publicPort}`;
}
export const tunnelOnline = (x: Pick<Row, "lastSeenAt">) => !!x.lastSeenAt && Date.now() - x.lastSeenAt.getTime() < 90_000;

/** 플랜이 내려갔을 때 쓸 수 있는 터널: 오래된 순서로 한도까지, 그리고 플랜이 지원하는 종류만 */
function usable(list: Row[], plan: TunnelPlan) {
  const ok = new Set(list.filter((x) => plan.kinds.includes(x.kind as TunnelKind)).slice(0, plan.tunnels).map((x) => x.id));
  return (x: Row) => ok.has(x.id);
}

export async function listTunnels(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true, points: true } });
  const plan = planOf(u);
  const list = await db.select().from(t.tunnels).where(eq(t.tunnels.userId, userId)).orderBy(asc(t.tunnels.createdAt));
  const can = usable(list, plan);
  return {
    plan, proUntil: u?.tunnelProUntil ?? null, points: u?.points ?? 0, relay: tunnelRelay(), host: tunnelHost(), bases: subdomainBases(),
    tunnels: list.map((x) => ({
      id: x.id, name: x.name, kind: x.kind, localPort: x.localPort, publicPort: x.publicPort, subdomain: x.subdomain,
      address: tunnelAddress(x, plan), online: tunnelOnline(x), usable: can(x), bytesTotal: x.bytesTotal, createdAt: x.createdAt,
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
  const plan = planOf(u);
  if (!plan.kinds.includes(input.kind)) throw new Error(`${TUNNEL_KINDS[input.kind].name}: 프로 플랜에서 쓸 수 있어요.`);
  const [n] = await db.select({ n: count() }).from(t.tunnels).where(eq(t.tunnels.userId, userId));
  if ((n?.n ?? 0) >= plan.tunnels) throw new Error(`${plan.name} 플랜은 ${plan.tunnels}개까지 만들 수 있어요.`);
  const token = newToken();
  const [row] = await db.insert(t.tunnels).values({
    userId, name: input.name.trim(), kind: input.kind, localPort: input.localPort ?? TUNNEL_KINDS[input.kind].port,
    publicPort: await freePort(), tokenHash: hash(token),
  }).returning();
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

/** 프로: 포트 없는 짧은 주소 (예: myworld.krl.kr). 마인크래프트 자바만 */
export async function setTunnelSubdomain(userId: string, id: string, sub: string | null, baseArg?: string) {
  const x = await own(userId, id);
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { tunnelProUntil: true } });
  if (sub && !planOf(u).shortAddress) throw new Error("짧은 주소는 프로 플랜에서 쓸 수 있어요.");
  if (sub && x.kind !== "java") throw new Error("짧은 주소는 마인크래프트 자바에서만 쓸 수 있어요.");
  await dropDns(x);
  if (!sub) { await db.update(t.tunnels).set({ subdomain: null, cfRecordIds: null }).where(eq(t.tunnels.id, id)); return null; }
  const base = baseArg && subdomainBases().includes(baseArg) ? baseArg : subdomainBases()[0]!;
  const name = sub.trim().toLowerCase();
  if (!SUB_RE.test(name)) throw new Error("영문 소문자 · 숫자 · - 로 3~32자.");
  const host = `${name}.${base}`;
  if (await db.query.tunnels.findFirst({ where: eq(t.tunnels.subdomain, host), columns: { id: true } })) throw new Error("이미 쓰고 있는 주소예요.");
  if (await db.query.domains.findFirst({ where: eq(t.domains.hostname, host), columns: { id: true } })) throw new Error("이미 쓰고 있는 주소예요.");
  if (!tunnelIp()) throw new Error("짧은 주소를 준비 중이에요. 잠시 뒤 다시 시도해 주세요.");
  const ids = await cloudflare.createGameSubdomain(name, tunnelIp(), x.publicPort, base);
  await db.update(t.tunnels).set({ subdomain: host, cfRecordIds: ids }).where(eq(t.tunnels.id, id));
  return host;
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
  const plan = planOf(u);
  const list = await db.select().from(t.tunnels).where(eq(t.tunnels.userId, x.userId)).orderBy(asc(t.tunnels.createdAt));
  if (!usable(list, plan)(x)) return { error: `${plan.name} 플랜에서는 이 터널을 쓸 수 없어요. 프로 플랜으로 바꾸거나 다른 터널을 지워 주세요.` } as const;
  return { tunnel: x, plan, address: tunnelAddress(x, plan), udp: TUNNEL_KINDS[x.kind as TunnelKind]?.udp ?? false } as const;
}

export const tunnelTokenHash = hash;

/** 중계 서버용: 접속 상태 · 쓴 양 기록 */
export async function touchTunnels(rows: { id: string; bytes: number }[]) {
  const now = new Date();
  for (const r of rows) {
    await db.update(t.tunnels).set({ lastSeenAt: now, bytesTotal: sqlAdd(r.bytes) }).where(eq(t.tunnels.id, r.id));
  }
}
const sqlAdd = (n: number) => sql`${t.tunnels.bytesTotal} + ${Math.max(0, Math.round(n))}`;
