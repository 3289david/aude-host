// Audefend: 모든 호스팅 서비스에 맞는 보호를 자동으로 정하고, 게이트웨이 · 웹 프록시 에이전트에 정책을 내려준다.
//
// 보호 방식 (Cloudflare 무료 플랜 기준, Spectrum 없음)
//   CLOUDFLARE  웹 · API: Cloudflare 프록시 + Tunnel(원본 IP 숨김) → 집 서버의 웹 Shield 프록시가 고객별 규칙 적용
//   GATEWAY     마크 · 게임 · TCP/UDP · VPS: 모든 게이트웨이의 nftables + 게이트웨이 안의 mc-shield.
//               접속 주소는 엣지 호스트(join.audest.kr) 하나로 모이고, 그 A 레코드 = 살아 있는 게이트웨이들 (shieldEdge.ts)
//   AGENT       봇: 밖에서 들어오는 연결이 없어 공격받을 입구가 없다 (나가는 연결만 씀)
//   PRIVATE     DB: 게이트웨이에서 허용 목록 IP 만 통과
import { createHash } from "node:crypto";
import { db, t, eq, and, gt, isNull, or, inArray, desc, sql, count } from "@aude/db";
import type { ShieldSettings } from "@aude/db/schema";
import type { ServerRow } from "./serverOps";
import { pteroClient } from "./pterodactyl";
import { randomToken } from "./security";
import { systemLog } from "./activity";

export type ShieldMode = "CLOUDFLARE" | "GATEWAY" | "AGENT" | "PRIVATE";
export type Profile = "web" | "api" | "game" | "tcp" | "udp" | "ssh" | "bot" | "db";

/** 종류 → 프로필 · 보호 방식 */
export function profileFor(s: Pick<ServerRow, "category">): { profile: Profile; mode: ShieldMode; label: string } {
  switch (s.category) {
    case "APP": return { profile: "web", mode: "CLOUDFLARE", label: "웹 공격 · 봇 차단, 서버 IP 숨김" };
    case "DISCORD_BOT": case "TELEGRAM_BOT": return { profile: "bot", mode: "AGENT", label: "밖에서 들어오는 연결이 없어 공격받을 입구가 없어요" };
    case "DATABASE": return { profile: "db", mode: "PRIVATE", label: "비공개 · 허용한 IP 만" };
    case "GENERAL": return { profile: "ssh", mode: "GATEWAY", label: "디도스 방어 · SSH 무차별 대입 차단" };
    case "VOICE": case "LAVALINK": return { profile: "udp", mode: "GATEWAY", label: "디도스 방어" };
    default: return { profile: "game", mode: "GATEWAY", label: "디도스 방어 · 봇 접속 차단" };
  }
}

export const DEFAULT_SETTINGS: Record<Profile, ShieldSettings> = Object.fromEntries((["web", "api", "game", "tcp", "udp", "ssh", "bot", "db"] as Profile[]).map((p) => [p, {
  connPerIp: p === "game" ? 8 : p === "ssh" ? 4 : 20,
  newConnPerSec: p === "game" ? 4 : p === "ssh" ? 2 : 10,
  udpPps: p === "game" ? 600 : 1500,
  webRpm: p === "api" ? 300 : 600,
  blockCountries: [], allowCountries: [],
  underAttack: false, autoBan: true, autoBanMinutes: 30, autoAttack: true, autoAttackUntil: null,
}])) as unknown as Record<Profile, ShieldSettings>;

/** 자동 공격 모드가 지금 켜져 있나 */
export const autoAttackActive = (st: ShieldSettings) => !!st.autoAttackUntil && new Date(st.autoAttackUntil).getTime() > Date.now();
/** 지금 공격 모드인가: 공격이 감지되면 자동으로만 켜진다 (직접 켜고 끄는 스위치는 없음) */
export const attackOn = (st: ShieldSettings) => autoAttackActive(st);

/** 공격 모드일 때 한도 (평소의 1/4, 최소값 보장). st.underAttack = 자동 감지 또는 전체 긴급 방어 */
export function effectiveLimits(st: ShieldSettings): ShieldSettings {
  // "한국에서만 접속" 은 없앴다: 예전에 켜 둔 값도 쓰지 않는다
  st = { ...st, allowCountries: [] };
  // underAttack 은 부르는 쪽이 계산해 넘긴다 (자동 감지 · 전체 긴급 방어)
  if (!st.underAttack) return st;
  return { ...st, connPerIp: Math.max(2, Math.floor(st.connPerIp / 4)), newConnPerSec: Math.max(1, Math.floor(st.newConnPerSec / 4)), udpPps: Math.max(100, Math.floor(st.udpPps / 4)), webRpm: Math.max(30, Math.floor(st.webRpm / 4)) };
}

/** 서버의 보호 정책 (없으면 종류에 맞게 만든다) */
export async function ensurePolicy(s: ServerRow) {
  const cur = await db.query.shieldPolicies.findFirst({ where: eq(t.shieldPolicies.serverId, s.id) });
  if (cur) return cur;
  const { profile, mode } = profileFor(s);
  // 게이트웨이는 고르지 않는다: 모든 게이트웨이가 모든 서비스를 맡는다
  const [row] = await db.insert(t.shieldPolicies).values({ serverId: s.id, profile, mode, settings: DEFAULT_SETTINGS[profile], gatewayId: null }).onConflictDoNothing().returning();
  return row ?? (await db.query.shieldPolicies.findFirst({ where: eq(t.shieldPolicies.serverId, s.id) }))!;
}

export async function updateSettings(serverId: string, patch: Partial<ShieldSettings>) {
  const cur = await db.query.shieldPolicies.findFirst({ where: eq(t.shieldPolicies.serverId, serverId) });
  if (!cur) throw new Error("보호 정책이 없어요.");
  const settings = { ...cur.settings, ...patch };
  await db.update(t.shieldPolicies).set({ settings }).where(eq(t.shieldPolicies.serverId, serverId));
  return settings;
}

// ───────── 게이트웨이 ─────────
const hash = (x: string) => createHash("sha256").update(x).digest("hex");
const ONLINE_MS = 90_000;
export const gatewayOnline = (g: { lastSeenAt: Date | null; enabled: boolean }) => g.enabled && !!g.lastSeenAt && Date.now() - g.lastSeenAt.getTime() < ONLINE_MS;

/** 게이트웨이(또는 웹 프록시) 등록 → 에이전트에 넣을 토큰은 이때 한 번만 보여 준다 */
export async function createGateway(input: { name: string; publicIp: string; region?: string; role?: "gateway" | "web" }) {
  const token = `ags_${randomToken(24)}`;
  const [g] = await db.insert(t.shieldGateways).values({ name: input.name, publicIp: input.publicIp, region: input.region ?? null, role: input.role ?? "gateway", tokenHash: hash(token) }).returning();
  return { gateway: g!, token };
}
export async function gatewayByToken(token: string) {
  if (!token.startsWith("ags_")) return null;
  return db.query.shieldGateways.findFirst({ where: eq(t.shieldGateways.tokenHash, hash(token)) });
}

/** 켜 둔 게이트웨이들 (역할 gateway) */
export async function gateways() {
  return db.select().from(t.shieldGateways).where(and(eq(t.shieldGateways.enabled, true), eq(t.shieldGateways.role, "gateway")));
}
/** 게이트웨이를 하나라도 켜 두었나 = 접속 주소를 게이트웨이로 보낸다 */
export async function gatewaysActive() {
  return (await gateways()).length > 0;
}
/** 지금 살아 있는 게이트웨이들의 공인 IP (엣지 DNS 에 넣을 것) */
export async function onlineGatewayIps() {
  return (await gateways()).filter(gatewayOnline).map((g) => g.publicIp);
}

/** 집 서버(원본) 주소: 게이트웨이가 WireGuard 로 넘겨줄 곳 */
const originIp = () => process.env.SHIELD_ORIGIN_IP || "10.66.1.1";

/** 서버가 쓰는 포트들 → 게이트웨이 포트 목록 (같은 번호로 연다) */
export async function syncPorts(s: ServerRow) {
  if (s.backend !== "PTERODACTYL" || !s.pteroIdentifier) return [];
  const allocs = await pteroClient.allocations(s.pteroIdentifier).catch(() => []);
  const def = allocs.find((a) => a.is_default);
  const ports = allocs.map((a) => ({
    proto: "both" as const, publicPort: a.port, target: originIp(), targetPort: a.port,
    ...(s.category === "MINECRAFT" && a.id === def?.id ? { game: "java" as const } : {}),
  }));
  await db.update(t.shieldPolicies).set({ ports }).where(eq(t.shieldPolicies.serverId, s.id));
  return ports;
}

/** 지금 막혀 있는 · 허용된 IP (만료 안 된 것) */
async function activeRules(serverIds: string[]) {
  const now = new Date();
  return db.select().from(t.shieldIpRules).where(and(
    or(isNull(t.shieldIpRules.expiresAt), gt(t.shieldIpRules.expiresAt, now)),
    serverIds.length ? or(isNull(t.shieldIpRules.serverId), inArray(t.shieldIpRules.serverId, serverIds)) : isNull(t.shieldIpRules.serverId),
  ));
}

/**
 * 게이트웨이로 받을 우리 시스템 포트. "공개포트[:집포트]/프로토콜" 를 쉼표로.
 * 기본 "22/tcp,2022/tcp" = SSH 게이트웨이(밖 22 → 집 22) + SFTP 2022.
 * 게이트웨이 자신의 관리용 SSH 는 gateway-setup.sh 가 2222 로 옮긴다 (옮기지 않은 게이트웨이는 에이전트가 22 를 넘기지 않는다)
 */
export function systemPorts(): { port: number; target: number; proto: "tcp" | "udp" | "both" }[] {
  const raw = process.env.SHIELD_SYSTEM_PORTS ?? "22/tcp,2022/tcp";
  return raw.split(",").map((x) => x.trim()).filter(Boolean).map((x) => {
    const [ports, pr] = x.split("/");
    const [pub, tgt] = (ports ?? "").split(":");
    return { port: Number(pub), target: Number(tgt ?? pub), proto: (pr === "udp" || pr === "both" ? pr : "tcp") as "tcp" | "udp" | "both" };
  }).filter((x) => [x.port, x.target].every((n) => Number.isInteger(n) && n > 0 && n < 65536));
}
/** 집 포트 → 밖에서 쓰는 포트 (게이트웨이가 있을 때 안내용) */
export const publicPortFor = (target: number) => systemPorts().find((x) => x.target === target)?.port ?? null;

/** 긴급 방어: 모든 서비스를 공격 모드로 */
export async function emergency(): Promise<boolean> {
  const r = await db.query.discordConfig.findFirst({ where: eq(t.discordConfig.key, "shield.emergency") });
  return r?.value === "on";
}

/** 에이전트가 15초마다 가져가는 설정 */
export async function agentConfig(gatewayId: string) {
  const g = await db.query.shieldGateways.findFirst({ where: eq(t.shieldGateways.id, gatewayId) });
  if (!g) throw new Error("게이트웨이 없음");
  const em = await emergency();

  if (g.role === "web") {
    // 웹 Shield: 호스트 → 앱 주소 + 규칙
    const rows = await db.select({ p: t.shieldPolicies, d: t.domains }).from(t.shieldPolicies)
      .innerJoin(t.domains, eq(t.domains.serverId, t.shieldPolicies.serverId)).where(eq(t.shieldPolicies.mode, "CLOUDFLARE"));
    const rules = await activeRules([...new Set(rows.map((r) => r.p.serverId))]);
    const hosts = rows.map(({ p, d }) => {
      const lim = effectiveLimits({ ...p.settings, underAttack: attackOn(p.settings) || em });
      const target = p.ports[0] ? `http://${p.ports[0].target}:${p.ports[0].targetPort}` : null;
      return { host: d.hostname, serverId: p.serverId, target, rpm: lim.webRpm, blockCountries: lim.blockCountries, allowCountries: lim.allowCountries, underAttack: lim.underAttack,
        block: rules.filter((r) => r.action === "block" && (!r.serverId || r.serverId === p.serverId)).map((r) => r.cidr),
        allow: rules.filter((r) => r.action === "allow" && r.serverId === p.serverId).map((r) => r.cidr) };
    }).filter((h) => h.target);
    return { role: "web" as const, emergency: em, hosts, version: hash(JSON.stringify(hosts)).slice(0, 12) };
  }

  // 모든 게이트웨이가 모든 서비스를 맡는다: 엣지 DNS 가 어느 게이트웨이로 보내도 같은 규칙
  const rows = await db.select({ p: t.shieldPolicies, features: t.servers.features }).from(t.shieldPolicies)
    .innerJoin(t.servers, eq(t.servers.id, t.shieldPolicies.serverId))
    .where(and(inArray(t.shieldPolicies.mode, ["GATEWAY", "PRIVATE"]), inArray(t.servers.status, ["ACTIVE", "SUSPENDED"])));
  const pols = rows.map((r) => r.p);
  const mcProxy = new Map(rows.map((r) => [r.p.serverId, r.features?.proxyProtocol === true]));
  const rules = await activeRules(pols.map((p) => p.serverId));
  const services = pols.map((p) => {
    const lim = effectiveLimits({ ...p.settings, underAttack: attackOn(p.settings) || em });
    return {
      serverId: p.serverId, profile: p.profile, private: p.mode === "PRIVATE", ports: p.ports, mcProxy: mcProxy.get(p.serverId) ?? false,
      connPerIp: lim.connPerIp, newConnPerSec: lim.newConnPerSec, udpPps: lim.udpPps, underAttack: lim.underAttack,
      autoBan: p.settings.autoBan, autoBanMinutes: p.settings.autoBanMinutes,
      blockCountries: lim.blockCountries, allowCountries: lim.allowCountries,
      allow: rules.filter((r) => r.action === "allow" && r.serverId === p.serverId).map((r) => r.cidr),
      block: rules.filter((r) => r.action === "block" && r.serverId === p.serverId).map((r) => r.cidr),
    };
  });
  // 우리 시스템 포트 (SFTP · SSH 게이트웨이 등): 집 IP 를 숨기려고 게이트웨이로 받는다
  const sys = systemPorts();
  if (sys.length) {
    const lim = effectiveLimits({ ...DEFAULT_SETTINGS.ssh, connPerIp: 10, newConnPerSec: 3, underAttack: em });
    services.push({
      serverId: "", profile: "ssh", private: false, mcProxy: false,
      ports: sys.map((x) => ({ proto: x.proto, publicPort: x.port, target: originIp(), targetPort: x.target })),
      connPerIp: lim.connPerIp, newConnPerSec: lim.newConnPerSec, udpPps: lim.udpPps, underAttack: lim.underAttack,
      autoBan: true, autoBanMinutes: 30, blockCountries: [], allowCountries: [], allow: [], block: [],
    });
  }
  const globalBlock = rules.filter((r) => r.action === "block" && !r.serverId).map((r) => r.cidr);
  const body = { services, globalBlock };
  return { role: "gateway" as const, emergency: em, ...body, version: hash(JSON.stringify(body)).slice(0, 12) };
}

/** 에이전트 보고: 상태 · 이벤트 · 자동 차단 */
export type AgentReport = {
  version?: string;
  stats: { ppsIn: number; ppsOut: number; bpsIn: number; bpsOut: number; conns: number; cpu: number; memPct: number; bans: number; linkMbps?: number; wgAgeSec?: number | null; mcPorts?: number; geoFail?: string[] };
  events?: { serverId?: string; kind: string; ip?: string; count?: number; detail?: unknown }[];
  bans?: { serverId?: string; ip: string; minutes: number; reason: string }[];
};
export async function recordReport(gatewayId: string, r: AgentReport) {
  await db.update(t.shieldGateways).set({ lastSeenAt: new Date(), stats: { ...r.stats, version: r.version } }).where(eq(t.shieldGateways.id, gatewayId));
  const evs = (r.events ?? []).slice(0, 200);
  if (evs.length) await db.insert(t.shieldEvents).values(evs.map((e) => ({ gatewayId, serverId: e.serverId || null, kind: e.kind.slice(0, 40), ip: e.ip ?? null, count: Math.max(1, Math.floor(e.count ?? 1)), detail: (e.detail ?? null) as never })));
  // 회선이 거의 찼다: 이보다 큰 공격은 VPS 회사의 디도스 방어가 막아야 한다
  const sat = evs.find((e) => e.kind === "link_saturated");
  if (sat) await systemLog("warn", "shield", `게이트웨이 회선이 거의 찼어요 (${sat.count ?? "?"} Mbps)`, { gatewayId, detail: sat.detail });
  for (const b of (r.bans ?? []).slice(0, 200)) {
    if (!validCidr(b.ip)) continue;
    await db.insert(t.shieldIpRules).values({ serverId: b.serverId || null, cidr: b.ip, action: "block", reason: b.reason.slice(0, 200), source: "auto", expiresAt: new Date(Date.now() + Math.min(1440, b.minutes) * 60_000) });
  }
  await autoAttack(evs, r.bans ?? []);
}

/**
 * 자동 공격 모드: 보고 한 번(약 15초)에 막은 양이 많거나 여러 IP 가 차단되면
 * 그 서비스의 공격 모드를 15분 켠다. 계속 공격이 오면 15분씩 늘어나고, 조용해지면 저절로 꺼진다.
 */
const ATTACK_HITS = 300, ATTACK_BANS = 5, ATTACK_MS = 15 * 60_000;
async function autoAttack(evs: NonNullable<AgentReport["events"]>, bans: NonNullable<AgentReport["bans"]>) {
  const score = new Map<string, { hits: number; bans: number }>();
  for (const e of evs) {
    if (!e.serverId || !["blocked", "rate_limited", "flood", "banned"].includes(e.kind)) continue;
    const x = score.get(e.serverId) ?? { hits: 0, bans: 0 };
    x.hits += Math.max(1, Math.floor(e.count ?? 1));
    score.set(e.serverId, x);
  }
  for (const b of bans) {
    if (!b.serverId) continue;
    const x = score.get(b.serverId) ?? { hits: 0, bans: 0 };
    x.bans += 1;
    score.set(b.serverId, x);
  }
  for (const [serverId, x] of score) {
    if (x.hits < ATTACK_HITS && x.bans < ATTACK_BANS) continue;
    const p = await db.query.shieldPolicies.findFirst({ where: eq(t.shieldPolicies.serverId, serverId) });
    if (!p) continue;
    const was = autoAttackActive(p.settings);
    await db.update(t.shieldPolicies).set({ settings: { ...p.settings, autoAttackUntil: new Date(Date.now() + ATTACK_MS).toISOString() } }).where(eq(t.shieldPolicies.serverId, serverId));
    if (!was) {
      await db.insert(t.shieldEvents).values({ serverId, kind: "attack_start", count: x.hits, detail: { auto: true, bans: x.bans } as never });
      const sv = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId), columns: { name: true, ownerId: true } });
      if (sv) void import("./discord").then((m) => m.dmUser(sv.ownerId, { title: `${sv.name} 에 공격이 들어오고 있어요`, body: "자동으로 막고 있어요. 따로 할 일은 없어요.", link: `/servers/${serverId}?tab=shield`, linkLabel: "보호 보기", tone: "warn", kind: "server" })).catch(() => undefined);
    }
  }
}

/** 시간이 지난 자동 공격 모드 끄기 (worker 가 주기적으로) */
export async function endAutoAttacks() {
  const rows = await db.select().from(t.shieldPolicies).where(sql`${t.shieldPolicies.settings}->>'autoAttackUntil' is not null`);
  for (const p of rows) {
    if (autoAttackActive(p.settings)) continue;
    await db.update(t.shieldPolicies).set({ settings: { ...p.settings, autoAttackUntil: null } }).where(eq(t.shieldPolicies.serverId, p.serverId));
    await db.insert(t.shieldEvents).values({ serverId: p.serverId, kind: "attack_end", detail: { auto: true } as never });
  }
}

// ───────── 웹 Shield (원본에서 고객별 규칙) ─────────
const ipToInt = (ip: string) => ip.split(".").reduce((a, o) => (a << 8) + (Number(o) & 255), 0) >>> 0;
/** IPv4 CIDR 또는 IP 하나 (IPv6 는 그대로 비교) */
export function ipIn(ip: string, cidr: string) {
  if (!cidr.includes("/")) return ip === cidr;
  if (ip.includes(":")) return false;
  const [net, bitsS] = cidr.split("/");
  const bits = Number(bitsS);
  if (!net || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipToInt(ip) & mask) === (ipToInt(net) & mask);
}
export const validCidr = (x: string) => /^(\d{1,3}\.){3}\d{1,3}(\/(\d|[12]\d|3[0-2]))?$/.test(x) && x.split("/")[0]!.split(".").every((o) => Number(o) <= 255) || /^[0-9a-f:]+(\/\d{1,3})?$/i.test(x);

// ───────── 보기용 ─────────
export async function serverShield(s: ServerRow) {
  const p = await ensurePolicy(s);
  const info = profileFor(s);
  const gws = p.mode === "GATEWAY" || p.mode === "PRIVATE" ? await gateways() : [];
  const online = gws.filter(gatewayOnline);
  const since = new Date(Date.now() - 86_400_000);
  const [blocked] = await db.select({ n: sql<number>`coalesce(sum(${t.shieldEvents.count}),0)::int` }).from(t.shieldEvents).where(and(eq(t.shieldEvents.serverId, s.id), gt(t.shieldEvents.createdAt, since)));
  const events = await db.select().from(t.shieldEvents).where(eq(t.shieldEvents.serverId, s.id)).orderBy(desc(t.shieldEvents.createdAt)).limit(30);
  const rules = await db.select().from(t.shieldIpRules).where(and(eq(t.shieldIpRules.serverId, s.id), or(isNull(t.shieldIpRules.expiresAt), gt(t.shieldIpRules.expiresAt, new Date())))).orderBy(desc(t.shieldIpRules.createdAt)).limit(200);
  // 보호 중 = 실제로 트래픽이 방어막을 지나는가
  const protectedNow = p.mode === "AGENT" ? true
    : p.mode === "CLOUDFLARE" ? !!(process.env.CF_API_TOKEN && process.env.CF_TUNNEL_ID)
    : online.length > 0;
  return {
    mode: p.mode, profile: p.profile, label: p.mode === "PRIVATE" && !protectedNow ? "비밀번호로 보호하고 있어요" : info.label, settings: { blockCountries: p.settings.blockCountries, allowCountries: p.settings.allowCountries }, ports: p.ports,
    autoAttackUntil: autoAttackActive(p.settings) ? p.settings.autoAttackUntil : null,
    gateways: { total: gws.length, online: online.length },
    protected: protectedNow, blocked24h: blocked?.n ?? 0, events, rules, emergency: await emergency(),
  };
}
