// IPv6 나눠 주기: 대역 등록 · 나누기, 서버마다 주소 하나 자동으로, 더 받기, 역방향 DNS, 방화벽,
// 어디서나 연결(WireGuard), 노드 에이전트가 가져갈 설정, 트래픽 기록, 백업과 복구.
//
// 흐름
//  1) 관리자가 받은 대역(/48 등)을 넣고 노드마다 servers(/64 이상) · docker(/64) · tunnels 대역으로 나눈다.
//  2) 서버를 만들면 그 노드의 servers 대역에서 무작위 주소 하나를 준다. 서버를 지우면 돌려받는다.
//  3) 노드의 aude-net 에이전트가 1분마다 desiredState 를 받아 nftables · 라우팅 · WireGuard 를 맞추고 트래픽을 보고한다.
//  4) 엣지(BGP 를 받는 VPS)가 통째 대역을 인터넷에 알리고, 노드마다 WireGuard 로 이어 맡긴 대역을 보낸다.
//     집 서버 → 엣지 → 인터넷. 집 서버는 공인 IPv6 이 없어도 되고 집 주소도 드러나지 않는다 (Audefend 게이트웨이와 같은 꼴).
import { randomBytes, generateKeyPairSync } from "node:crypto";
import { resolve6 } from "node:dns/promises";
import { db, t, eq, and, inArray, isNull, isNotNull, sql, desc, gte, count } from "@aude/db";
import type { Ip6Rule } from "@aude/db/schema";
import { cleanRules, inCidr, normalizeCidr, normalizeIp6, overlaps, parseCidr, ptrName, ptrZone, randomIn, subnet, subnetCount } from "./ip6math";
import { cloudflare } from "./cloudflare";
import { encrypt, decrypt } from "./security";
import { logActivity, systemLog } from "./activity";
import { HOST_RE } from "./hostnames";

type ServerRow = typeof t.servers.$inferSelect;
type AddrRow = typeof t.ip6Addresses.$inferSelect;
type TunnelRow = typeof t.ip6Tunnels.$inferSelect;
type PrefixRow = typeof t.ip6Prefixes.$inferSelect;

export const PURPOSES = ["block", "servers", "docker", "tunnels"] as const;
export type Purpose = (typeof PURPOSES)[number];

/** 서버 하나가 기본 주소 말고 더 받을 수 있는 주소 수 (무료). 기본 주소까지 서버마다 10개 */
export const EXTRA_PER_SERVER = Number(process.env.IPV6_EXTRA_PER_SERVER ?? 9);
/** 한 사람이 만들 수 있는 어디서나 연결 수 (연결마다 /64) */
export const TUNNELS_PER_USER = Number(process.env.IPV6_TUNNELS_PER_USER ?? 3);
const TUNNEL_LEN = 64;
/** 에이전트가 이 시간 안에 보고했으면 살아 있다고 본다 */
const AGENT_FRESH_MS = 10 * 60_000;

const rand = (n: number) => new Uint8Array(randomBytes(n));

// ───────────── 엣지 (집 서버 → 엣지 → 인터넷) ─────────────
type EdgeRow = typeof t.ip6Edges.$inferSelect;
const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const EDGE_HOST_RE = /^([a-z0-9-]+\.)+[a-z]{2,}$|^\d{1,3}(\.\d{1,3}){3}$|^[0-9a-f:]+$/i;
export const endpointOf = (e: { host: string; port: number }) => `${e.host.includes(":") ? `[${e.host}]` : e.host}:${e.port}`;

/** 대역의 맨 위(통째 대역)까지 올라간다 */
async function rootOf(p: PrefixRow, all?: PrefixRow[]): Promise<PrefixRow> {
  const rows = all ?? await db.select().from(t.ip6Prefixes);
  let cur = p;
  for (let i = 0; i < 16 && cur.parentId; i++) { const up = rows.find((r) => r.id === cur.parentId); if (!up) break; cur = up; }
  return cur;
}
/** 노드가 붙을 엣지: 맡은 대역이 나온 통째 대역의 엣지 */
async function edgeOfNode(prefixes: PrefixRow[]): Promise<EdgeRow | null> {
  if (!prefixes.length) return null;
  const all = await db.select().from(t.ip6Prefixes);
  for (const p of prefixes) {
    const root = await rootOf(p, all);
    if (root.edgeId) { const e = await db.query.ip6Edges.findFirst({ where: eq(t.ip6Edges.id, root.edgeId) }); if (e) return e; }
  }
  return null;
}

export async function listEdges() {
  const rows = await db.select().from(t.ip6Edges).orderBy(t.ip6Edges.createdAt);
  const blocks = await db.select({ id: t.ip6Prefixes.id, cidr: t.ip6Prefixes.cidr, edgeId: t.ip6Prefixes.edgeId }).from(t.ip6Prefixes).where(isNotNull(t.ip6Prefixes.edgeId));
  return rows.map(({ secret: _s, ...e }) => ({ ...e, endpoint: endpointOf(e), live: !!e.lastSeenAt && Date.now() - e.lastSeenAt.getTime() < AGENT_FRESH_MS, blocks: blocks.filter((b) => b.edgeId === e.id).map((b) => b.cidr) }));
}

/** 엣지 추가: 설치할 때 넣을 키는 지금 한 번만 돌려준다 */
export async function addEdge(input: { name: string; host: string; port?: number }, actorId: string) {
  const host = input.host.trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (!EDGE_HOST_RE.test(host)) throw new Error("엣지의 공인 IP 나 주소를 넣어 주세요.");
  const port = input.port ?? 51821;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("포트는 1024~65535 사이로 넣어 주세요.");
  const secret = randomBytes(32).toString("hex");
  const [row] = await db.insert(t.ip6Edges).values({ name: input.name.trim().slice(0, 40) || "엣지", host, port, secret }).returning();
  await logActivity({ userId: actorId, action: "ipv6.edge_added", meta: { name: row!.name, host } });
  return { id: row!.id, secret };
}

export async function deleteEdge(id: string, actorId: string) {
  const used = await db.select({ id: t.ip6Prefixes.id }).from(t.ip6Prefixes).where(eq(t.ip6Prefixes.edgeId, id));
  if (used.length) throw new Error("이 엣지에 맡긴 대역을 먼저 다른 엣지로 옮기거나 풀어 주세요.");
  await db.delete(t.ip6Edges).where(eq(t.ip6Edges.id, id));
  await logActivity({ userId: actorId, action: "ipv6.edge_deleted", meta: { id } });
}

/** 통째 대역을 엣지에 맡긴다 (null 이면 노드가 직접 알린다) */
export async function setBlockEdge(prefixId: string, edgeId: string | null, actorId: string) {
  const p = await db.query.ip6Prefixes.findFirst({ where: eq(t.ip6Prefixes.id, prefixId) });
  if (!p || p.parentId) throw new Error("통째 대역만 엣지에 맡길 수 있어요.");
  if (edgeId && !(await db.query.ip6Edges.findFirst({ where: eq(t.ip6Edges.id, edgeId) }))) throw new Error("엣지를 찾을 수 없어요.");
  await db.update(t.ip6Prefixes).set({ edgeId, ...(edgeId ? { announce: true } : {}) }).where(eq(t.ip6Prefixes.id, prefixId));
  await logActivity({ userId: actorId, action: "ipv6.block_edge", meta: { cidr: p.cidr, edgeId } });
}

export type EdgeState = {
  version: string;
  /** BGP 로 알릴 통째 대역 */
  announce: string[];
  /** 이어진 노드: 이 대역들을 그 노드로 보낸다 */
  peers: { node: string; publicKey: string; prefixes: string[] }[];
};

export async function edgeState(edgeId: string): Promise<EdgeState> {
  const all = await db.select().from(t.ip6Prefixes);
  const blocks = all.filter((p) => !p.parentId && p.edgeId === edgeId);
  const under = new Set(blocks.map((b) => b.id));
  const byNode = new Map<string, string[]>();
  for (const p of all) {
    if (!p.nodeId || p.purpose === "block") continue;
    const root = await rootOf(p, all);
    if (!under.has(root.id)) continue;
    byNode.set(p.nodeId, [...(byNode.get(p.nodeId) ?? []), p.cidr]);
  }
  const nodes = byNode.size ? await db.select({ id: t.nodes.id, name: t.nodes.name, key: t.nodes.ip6UpKey }).from(t.nodes).where(inArray(t.nodes.id, [...byNode.keys()])) : [];
  const state = {
    announce: blocks.filter((b) => b.announce).map((b) => b.cidr),
    peers: nodes.filter((n) => n.key && WG_KEY_RE.test(n.key)).map((n) => ({ node: n.name, publicKey: n.key!, prefixes: byNode.get(n.id)!.sort() })),
  };
  const { createHash } = await import("node:crypto");
  return { version: createHash("sha256").update(JSON.stringify(state)).digest("hex").slice(0, 16), ...state };
}

export async function edgeReport(edgeId: string, r: { publicKey?: string }) {
  await db.update(t.ip6Edges).set({ lastSeenAt: new Date(), ...(r.publicKey && WG_KEY_RE.test(r.publicKey) ? { publicKey: r.publicKey } : {}) }).where(eq(t.ip6Edges.id, edgeId));
}

// ───────────── 대역 (관리자) ─────────────

export async function listPrefixes() {
  const rows = await db.select().from(t.ip6Prefixes).orderBy(t.ip6Prefixes.cidr);
  const used = await db.select({ p: t.ip6Addresses.prefixId, n: count() }).from(t.ip6Addresses).groupBy(t.ip6Addresses.prefixId);
  const tun = await db.select({ p: t.ip6Tunnels.prefixId, n: count() }).from(t.ip6Tunnels).groupBy(t.ip6Tunnels.prefixId);
  const u = new Map(used.map((r) => [r.p, Number(r.n)]));
  const tu = new Map(tun.map((r) => [r.p, Number(r.n)]));
  return rows.map((r) => ({ ...r, addresses: u.get(r.id) ?? 0, tunnels: tu.get(r.id) ?? 0 }));
}

/** 통째로 받은 대역 등록 (예: 2001:db8:1234::/48) */
export async function addBlock(cidrIn: string, label: string | null, actorId: string) {
  const cidr = normalizeCidr(cidrIn);
  const { len } = parseCidr(cidr);
  if (len < 29 || len > 64) throw new Error("/29 부터 /64 까지의 대역만 넣을 수 있어요.");
  if (!inCidr(cidr.split("/")[0]!, "2000::/3")) throw new Error("공인 대역(2000::/3)만 넣을 수 있어요.");
  const blocks = await db.select().from(t.ip6Prefixes).where(isNull(t.ip6Prefixes.parentId));
  if (blocks.some((b) => overlaps(b.cidr, cidr))) throw new Error("이미 등록한 대역과 겹쳐요.");
  const [row] = await db.insert(t.ip6Prefixes).values({ cidr, label, purpose: "block" }).returning();
  await logActivity({ userId: actorId, action: "ipv6.block_added", meta: { cidr } });
  return row!;
}

/** 대역을 나눠 노드에 맡긴다. 비어 있는 앞쪽부터 count 개 */
export async function carve(input: { parentId: string; len: number; purpose: Purpose; nodeId: string | null; announce?: boolean; count?: number; label?: string | null }, actorId: string) {
  const parent = await db.query.ip6Prefixes.findFirst({ where: eq(t.ip6Prefixes.id, input.parentId) });
  if (!parent) throw new Error("대역을 찾을 수 없어요.");
  if (input.purpose === "block") throw new Error("나눈 대역의 쓰임새를 골라 주세요.");
  const p = parseCidr(parent.cidr);
  if (input.len <= p.len || input.len > 64) throw new Error(`/${p.len + 1} 부터 /64 까지로 나눌 수 있어요.`);
  if (input.purpose === "docker" && input.len !== 64) throw new Error("컨테이너 망은 /64 로 나눠 주세요.");
  if (input.purpose === "tunnels" && input.len > TUNNEL_LEN - 1) throw new Error("어디서나 연결 대역은 /63 보다 커야 해요 (연결마다 /64).");
  const children = await db.select().from(t.ip6Prefixes).where(eq(t.ip6Prefixes.parentId, parent.id));
  const want = Math.min(Math.max(1, input.count ?? 1), 64);
  const total = subnetCount(parent.cidr, input.len);
  const made: PrefixRow[] = [];
  for (let i = 0n; i < total && made.length < want; i++) {
    const c = subnet(parent.cidr, input.len, i);
    if (children.some((x) => overlaps(x.cidr, c)) || made.some((x) => overlaps(x.cidr, c))) continue;
    const [row] = await db.insert(t.ip6Prefixes).values({ cidr: c, parentId: parent.id, nodeId: input.nodeId, purpose: input.purpose, announce: !!input.announce, label: input.label ?? null }).returning();
    made.push(row!);
  }
  if (!made.length) throw new Error("남은 자리가 없어요.");
  await logActivity({ userId: actorId, action: "ipv6.carved", meta: { parent: parent.cidr, made: made.map((m) => m.cidr), purpose: input.purpose } });
  return made;
}

export async function updatePrefix(id: string, patch: { nodeId?: string | null; announce?: boolean; label?: string | null }, actorId: string) {
  const [row] = await db.update(t.ip6Prefixes).set(patch).where(eq(t.ip6Prefixes.id, id)).returning();
  if (!row) throw new Error("대역을 찾을 수 없어요.");
  await logActivity({ userId: actorId, action: "ipv6.prefix_updated", meta: { cidr: row.cidr, ...patch } });
  return row;
}

/** 쓰는 주소나 연결이 없을 때만 지운다 */
export async function deletePrefix(id: string, actorId: string) {
  const row = await db.query.ip6Prefixes.findFirst({ where: eq(t.ip6Prefixes.id, id) });
  if (!row) return;
  const kids = await db.select({ id: t.ip6Prefixes.id }).from(t.ip6Prefixes).where(eq(t.ip6Prefixes.parentId, id));
  if (kids.length) throw new Error("나눈 대역을 먼저 지워 주세요.");
  const [a] = await db.select({ n: count() }).from(t.ip6Addresses).where(eq(t.ip6Addresses.prefixId, id));
  const [b] = await db.select({ n: count() }).from(t.ip6Tunnels).where(eq(t.ip6Tunnels.prefixId, id));
  if (Number(a?.n) || Number(b?.n)) throw new Error("이 대역에서 준 주소가 남아 있어요.");
  await db.delete(t.ip6Prefixes).where(eq(t.ip6Prefixes.id, id));
  await logActivity({ userId: actorId, action: "ipv6.prefix_deleted", meta: { cidr: row.cidr } });
}

// ───────────── 서버 주소 ─────────────

async function freeAddress(prefix: PrefixRow): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const a = randomIn(prefix.cidr, rand);
    const hit = await db.query.ip6Addresses.findFirst({ where: eq(t.ip6Addresses.address, a), columns: { id: true } });
    if (!hit) return a;
  }
  throw new Error("빈 주소를 찾지 못했어요.");
}

async function serverPrefix(nodeId: string | null) {
  if (!nodeId) return null;
  return (await db.query.ip6Prefixes.findFirst({ where: and(eq(t.ip6Prefixes.nodeId, nodeId), eq(t.ip6Prefixes.purpose, "servers")) })) ?? null;
}

/** 서버의 기본 IPv6. 없으면 만든다. 노드에 대역이 없으면 null */
export async function assignMain(server: ServerRow): Promise<AddrRow | null> {
  const cur = await db.query.ip6Addresses.findFirst({ where: and(eq(t.ip6Addresses.serverId, server.id), eq(t.ip6Addresses.kind, "main")) });
  if (cur) return cur;
  const prefix = await serverPrefix(server.nodeId);
  if (!prefix) return null;
  const [row] = await db.insert(t.ip6Addresses).values({ prefixId: prefix.id, address: await freeAddress(prefix), ownerId: server.ownerId, serverId: server.id, kind: "main" }).onConflictDoNothing().returning();
  if (row) await logActivity({ serverId: server.id, userId: null, action: "ipv6.assigned", meta: { address: row.address } });
  return row ?? null;
}

/** 주소 더 받기 (무료, 서버마다 EXTRA_PER_SERVER 개) */
export async function addExtra(server: ServerRow, actorId: string, label?: string | null, kind: "extra" | "api" = "extra") {
  const prefix = await serverPrefix(server.nodeId);
  if (!prefix) throw new Error("이 서버가 있는 곳에는 아직 IPv6 가 준비되지 않았어요.");
  const [n] = await db.select({ n: count() }).from(t.ip6Addresses).where(and(eq(t.ip6Addresses.serverId, server.id), sql`${t.ip6Addresses.kind} <> 'main'`));
  if (Number(n?.n) >= EXTRA_PER_SERVER) throw new Error(`서버마다 ${EXTRA_PER_SERVER}개까지 더 받을 수 있어요.`);
  await assignMain(server);
  const [row] = await db.insert(t.ip6Addresses).values({ prefixId: prefix.id, address: await freeAddress(prefix), ownerId: server.ownerId, serverId: server.id, kind, label: label?.slice(0, 40) || null }).returning();
  await logActivity({ serverId: server.id, userId: actorId, action: "ipv6.added", meta: { address: row!.address } });
  return row!;
}

async function dropRecords(a: AddrRow) {
  for (const id of [a.ptrRecordId, a.aaaaRecordId]) if (id) await cloudflare.deleteRecord(id).catch(() => undefined);
}

/** 더 받은 주소 돌려주기. 기본 주소는 서버를 지울 때 돌아간다 */
export async function removeAddress(addr: AddrRow, actorId: string) {
  if (addr.kind === "main") throw new Error("기본 주소는 지울 수 없어요. 서버를 지우면 함께 돌아가요.");
  await dropRecords(addr);
  await db.delete(t.ip6Addresses).where(eq(t.ip6Addresses.id, addr.id));
  await logActivity({ serverId: addr.serverId, userId: actorId, action: "ipv6.removed", meta: { address: addr.address } });
}

/** 서버를 지울 때 그 서버의 주소를 모두 돌려받는다 */
export async function releaseServer(serverId: string) {
  const rows = await db.select().from(t.ip6Addresses).where(eq(t.ip6Addresses.serverId, serverId));
  for (const r of rows) await dropRecords(r);
  if (rows.length) await db.delete(t.ip6Addresses).where(eq(t.ip6Addresses.serverId, serverId));
  return rows.length;
}

export async function serverAddresses(serverId: string) {
  return db.select().from(t.ip6Addresses).where(eq(t.ip6Addresses.serverId, serverId)).orderBy(sql`${t.ip6Addresses.kind} = 'main' desc`, t.ip6Addresses.createdAt);
}

export async function setLabel(addr: AddrRow, label: string | null) {
  await db.update(t.ip6Addresses).set({ label: label?.trim().slice(0, 40) || null }).where(eq(t.ip6Addresses.id, addr.id));
}

export async function setRules(addr: AddrRow, rules: Ip6Rule[], openServerPorts: boolean, actorId: string) {
  const clean = cleanRules(rules);
  await db.update(t.ip6Addresses).set({ rules: clean, openServerPorts }).where(eq(t.ip6Addresses.id, addr.id));
  await logActivity({ serverId: addr.serverId, userId: actorId, action: "ipv6.firewall", meta: { address: addr.address, rules: clean.length, openServerPorts } });
}

/** 역방향 DNS 가 켜져 있나 (역방향 존을 맡겨 둔 경우) */
export function ptrReady(): boolean {
  return !!process.env.IPV6_PTR_ZONE?.trim();
}

/**
 * 역방향 DNS (PTR). 남의 이름을 쓰지 못하게, 그 이름의 AAAA 가 이 주소를 가리킬 때만 받는다.
 * 빈 값이면 지운다.
 */
export async function setPtr(addr: AddrRow, hostIn: string | null, actorId: string) {
  const host = hostIn?.trim().toLowerCase().replace(/\.$/, "") || null;
  if (host) {
    if (!HOST_RE.test(host)) throw new Error("주소 형식이 맞지 않아요. 예: bot.mine.pub");
    const v6 = await resolve6(host).catch(() => [] as string[]);
    if (!v6.map((x) => normalizeIp6(x)).includes(addr.address)) throw new Error(`${host} 의 AAAA 레코드가 ${addr.address} 를 가리켜야 해요. 먼저 AAAA 를 넣어 주세요.`);
  }
  if (addr.ptrRecordId) await cloudflare.deleteRecord(addr.ptrRecordId).catch(() => undefined);
  let ptrRecordId: string | null = null;
  const zone = process.env.IPV6_PTR_ZONE?.trim();
  if (host && zone) ptrRecordId = (await cloudflare.createRecord({ type: "PTR", name: ptrName(addr.address), content: host, ttl: 3600 }, zone)).id;
  await db.update(t.ip6Addresses).set({ ptr: host, ptrRecordId }).where(eq(t.ip6Addresses.id, addr.id));
  await logActivity({ serverId: addr.serverId, userId: actorId, action: "ipv6.ptr", meta: { address: addr.address, host } });
}

/** 역방향 존 이름을 받은 대역에서 계산 (관리자 화면 안내용) */
export const reverseZoneOf = ptrZone;

// ───────────── 어디서나 연결 (WireGuard) ─────────────

function wgKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("x25519");
  const b64 = (k: string) => Buffer.from(k, "base64url").toString("base64");
  return { pub: b64(publicKey.export({ format: "jwk" }).x!), priv: b64(privateKey.export({ format: "jwk" }).d!) };
}

export async function listTunnels(ownerId: string) {
  return db.select().from(t.ip6Tunnels).where(eq(t.ip6Tunnels.ownerId, ownerId)).orderBy(t.ip6Tunnels.createdAt);
}

export async function createTunnel(ownerId: string, nameIn: string) {
  const name = nameIn.trim().slice(0, 30) || "내 컴퓨터";
  const [n] = await db.select({ n: count() }).from(t.ip6Tunnels).where(eq(t.ip6Tunnels.ownerId, ownerId));
  if (Number(n?.n) >= TUNNELS_PER_USER) throw new Error(`연결은 ${TUNNELS_PER_USER}개까지 만들 수 있어요.`);
  const pools = await db.select().from(t.ip6Prefixes).where(and(eq(t.ip6Prefixes.purpose, "tunnels"), isNotNull(t.ip6Prefixes.nodeId)));
  const nodes = pools.length ? await db.select().from(t.nodes).where(inArray(t.nodes.id, pools.map((p) => p.nodeId!))) : [];
  const live = new Set(nodes.filter((x) => x.wgPublicKey && x.wgEndpoint).map((x) => x.id));
  const used = await db.select({ cidr: t.ip6Tunnels.cidr, prefixId: t.ip6Tunnels.prefixId }).from(t.ip6Tunnels);
  for (const pool of pools.filter((p) => live.has(p.nodeId!))) {
    const taken = new Set(used.filter((u) => u.prefixId === pool.id).map((u) => u.cidr));
    const total = subnetCount(pool.cidr, TUNNEL_LEN);
    // 앞에서부터 빈 /64. 지운 자리는 다시 쓴다
    for (let i = 0n; i < total && i < 1_000_000n; i++) {
      const cidr = subnet(pool.cidr, TUNNEL_LEN, i);
      if (taken.has(cidr)) continue;
      const k = wgKeys();
      const [row] = await db.insert(t.ip6Tunnels).values({ ownerId, prefixId: pool.id, nodeId: pool.nodeId!, name, cidr, publicKey: k.pub, privateKeyEnc: encrypt(k.priv) }).onConflictDoNothing().returning();
      if (!row) continue;
      await logActivity({ userId: ownerId, action: "ipv6.tunnel_created", meta: { cidr } });
      return row;
    }
  }
  throw new Error("지금은 연결을 만들 수 없어요. 잠시 뒤에 다시 해 주세요.");
}

export async function deleteTunnel(tun: TunnelRow, actorId: string) {
  await db.delete(t.ip6Tunnels).where(eq(t.ip6Tunnels.id, tun.id));
  await logActivity({ userId: actorId, action: "ipv6.tunnel_deleted", meta: { cidr: tun.cidr } });
}

export async function setTunnelRules(tun: TunnelRow, rules: Ip6Rule[]) {
  await db.update(t.ip6Tunnels).set({ rules: cleanRules(rules) }).where(eq(t.ip6Tunnels.id, tun.id));
}

/** 내 컴퓨터에 넣을 WireGuard 설정 파일 */
export async function tunnelConfig(tun: TunnelRow): Promise<string> {
  const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, tun.nodeId) });
  if (!node?.wgPublicKey || !node.wgEndpoint) throw new Error("연결할 곳이 아직 준비되지 않았어요.");
  const host = `${tun.cidr.split("/")[0]}1`;
  return [
    "[Interface]",
    `# ${tun.name}`,
    `PrivateKey = ${decrypt(tun.privateKeyEnc)}`,
    `Address = ${host}/64`,
    "DNS = 2606:4700:4700::1111, 1.1.1.1",
    "",
    "[Peer]",
    `PublicKey = ${node.wgPublicKey}`,
    `Endpoint = ${node.wgEndpoint}`,
    "AllowedIPs = ::/0",
    "PersistentKeepalive = 25",
    "",
  ].join("\n");
}

// ───────────── 노드 에이전트 ─────────────

export type DesiredState = {
  version: string;
  announce: string[];
  /** 엣지로 가는 길. 있으면 노드는 BGP 를 하지 않고, 맡은 대역의 들고 나는 트래픽이 모두 이 터널로 간다 */
  uplink: { publicKey: string; endpoint: string; edge: string } | null;
  local: string[];
  docker: string | null;
  tunnels: { pool: string[]; peers: { publicKey: string; cidr: string; rules: Ip6Rule[] }[] };
  addresses: { address: string; backend: "PTERODACTYL" | "LXC"; container: string | null; main: boolean; openServerPorts: boolean; rules: Ip6Rule[] }[];
};

/** 노드가 지금 가져야 할 IPv6 설정 */
export async function desiredState(nodeId: string): Promise<DesiredState> {
  const prefixes = await db.select().from(t.ip6Prefixes).where(eq(t.ip6Prefixes.nodeId, nodeId));
  const ids = prefixes.map((p) => p.id);
  const addrs = ids.length ? await db.select({ a: t.ip6Addresses, s: t.servers }).from(t.ip6Addresses).leftJoin(t.servers, eq(t.servers.id, t.ip6Addresses.serverId)).where(inArray(t.ip6Addresses.prefixId, ids)) : [];
  const peers = await db.select().from(t.ip6Tunnels).where(eq(t.ip6Tunnels.nodeId, nodeId));
  const edge = await edgeOfNode(prefixes);
  const state: Omit<DesiredState, "version"> = {
    announce: edge ? [] : prefixes.filter((p) => p.announce).map((p) => p.cidr),
    uplink: edge?.publicKey ? { publicKey: edge.publicKey, endpoint: endpointOf(edge), edge: edge.name } : null,
    local: prefixes.filter((p) => p.purpose === "servers").map((p) => p.cidr),
    docker: prefixes.find((p) => p.purpose === "docker")?.cidr ?? null,
    tunnels: { pool: prefixes.filter((p) => p.purpose === "tunnels").map((p) => p.cidr), peers: peers.map((p) => ({ publicKey: p.publicKey, cidr: p.cidr, rules: p.rules })) },
    addresses: addrs
      // 정지 · 만료된 서버는 설정에서 빼서 트래픽이 흐르지 않게 한다
      .filter(({ s }) => !s || s.status === "ACTIVE")
      .map(({ a, s }) => ({ address: a.address, backend: (s?.backend ?? "PTERODACTYL") as "PTERODACTYL" | "LXC", container: s?.backend === "LXC" ? s.lxcName : s?.pteroIdentifier ?? null, main: a.kind === "main", openServerPorts: a.openServerPorts, rules: a.rules })),
  };
  const { createHash } = await import("node:crypto");
  return { version: createHash("sha256").update(JSON.stringify(state)).digest("hex").slice(0, 16), ...state };
}

export type AgentReport = {
  wgPublicKey?: string;
  /** 엣지로 가는 WireGuard 공개키 */
  upPublicKey?: string;
  /** 엣지와 마지막으로 주고받은 때 (초) */
  upHandshakeAt?: number;
  wgEndpoint?: string;
  /** 지난 보고 이후 늘어난 바이트 (주소별) */
  addresses?: { address: string; rx: number; tx: number; conns: number }[];
  tunnels?: { publicKey: string; rx: number; tx: number; handshakeAt?: number }[];
};

const hourOf = (d = new Date()) => new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000);

export async function applyReport(nodeId: string, r: AgentReport) {
  const now = new Date();
  const set: Partial<typeof t.nodes.$inferInsert> = { ip6AgentAt: now };
  if (r.wgPublicKey && /^[A-Za-z0-9+/]{43}=$/.test(r.wgPublicKey)) set.wgPublicKey = r.wgPublicKey;
  if (r.wgEndpoint && /^[\w.:\[\]-]{3,80}:\d{2,5}$/.test(r.wgEndpoint)) set.wgEndpoint = r.wgEndpoint;
  if (r.upPublicKey && WG_KEY_RE.test(r.upPublicKey)) set.ip6UpKey = r.upPublicKey;
  if (r.upHandshakeAt && r.upHandshakeAt > 0) set.ip6UpAt = new Date(r.upHandshakeAt * 1000);
  await db.update(t.nodes).set(set).where(eq(t.nodes.id, nodeId));
  const hour = hourOf(now);
  for (const a of (r.addresses ?? []).slice(0, 5000)) {
    const rx = Math.max(0, Math.floor(a.rx) || 0), tx = Math.max(0, Math.floor(a.tx) || 0), conns = Math.max(0, Math.floor(a.conns) || 0);
    let addr: string;
    try { addr = normalizeIp6(a.address); } catch { continue; }
    const [row] = await db.update(t.ip6Addresses).set({ rxBytes: sql`${t.ip6Addresses.rxBytes} + ${rx}`, txBytes: sql`${t.ip6Addresses.txBytes} + ${tx}`, conns, ...(rx || tx ? { lastSeenAt: now } : {}) }).where(eq(t.ip6Addresses.address, addr)).returning({ id: t.ip6Addresses.id });
    if (!row || (!rx && !tx && !conns)) continue;
    await db.insert(t.ip6Usage).values({ addressId: row.id, hour, rx, tx, conns }).onConflictDoUpdate({
      target: [t.ip6Usage.addressId, t.ip6Usage.hour],
      set: { rx: sql`${t.ip6Usage.rx} + ${rx}`, tx: sql`${t.ip6Usage.tx} + ${tx}`, conns: sql`greatest(${t.ip6Usage.conns}, ${conns})` },
    });
  }
  for (const x of (r.tunnels ?? []).slice(0, 5000)) {
    const rx = Math.max(0, Math.floor(x.rx) || 0), tx = Math.max(0, Math.floor(x.tx) || 0);
    await db.update(t.ip6Tunnels).set({ rxBytes: sql`${t.ip6Tunnels.rxBytes} + ${rx}`, txBytes: sql`${t.ip6Tunnels.txBytes} + ${tx}`, ...(x.handshakeAt ? { handshakeAt: new Date(x.handshakeAt * 1000) } : {}) })
      .where(and(eq(t.ip6Tunnels.nodeId, nodeId), eq(t.ip6Tunnels.publicKey, x.publicKey)));
  }
}

export function agentFresh(node: { ip6AgentAt: Date | null } | null | undefined): boolean {
  return !!node?.ip6AgentAt && Date.now() - node.ip6AgentAt.getTime() < AGENT_FRESH_MS;
}

/** 지운 DNS 레코드를 잊는다 (주소를 다시 만들 때 AAAA 도 다시 붙게) */
export async function forgetRecords(ids: string[]) {
  if (!ids.length) return;
  await db.update(t.ip6Addresses).set({ aaaaRecordId: null }).where(inArray(t.ip6Addresses.aaaaRecordId, ids));
}

/** 서버 주소(name.mine.pub)에 AAAA 붙이기. 노드 에이전트가 살아 있을 때만 (안 그러면 IPv6 로 오는 사람이 못 들어온다) */
export async function syncAaaa(serverId?: string) {
  const rows = await db.select({ a: t.ip6Addresses, s: t.servers, n: t.nodes }).from(t.ip6Addresses)
    .innerJoin(t.servers, eq(t.servers.id, t.ip6Addresses.serverId)).innerJoin(t.nodes, eq(t.nodes.id, t.servers.nodeId))
    .where(and(eq(t.ip6Addresses.kind, "main"), isNull(t.ip6Addresses.aaaaRecordId), eq(t.servers.status, "ACTIVE"), ...(serverId ? [eq(t.servers.id, serverId)] : [])));
  let made = 0;
  // 게이트웨이를 쓰면 주소가 CNAME 이라 AAAA 를 함께 둘 수 없다
  const { gatewaysActive } = await import("./shield");
  if (rows.length && (await gatewaysActive().catch(() => false))) return 0;
  for (const { a, s, n } of rows) {
    if (!agentFresh(n) || s.category === "APP") continue;
    const d = await db.query.domains.findFirst({ where: and(eq(t.domains.serverId, s.id), eq(t.domains.type, "SUBDOMAIN")) });
    if (!d) continue;
    const base = d.hostname.split(".").slice(-2).join(".");
    try {
      const rec = await cloudflare.createRecord({ type: "AAAA", name: d.hostname, content: a.address, proxied: false }, base);
      await db.update(t.ip6Addresses).set({ aaaaRecordId: rec.id }).where(eq(t.ip6Addresses.id, a.id));
      await db.update(t.domains).set({ cfRecordIds: [...d.cfRecordIds, rec.id] }).where(eq(t.domains.id, d.id));
      made++;
    } catch (e) {
      await systemLog("warn", "ipv6", "AAAA 만들기 실패", { serverId: s.id, e: String(e) });
    }
  }
  return made;
}

// ───────────── 보기 · 기록 ─────────────

export async function usageOf(addressIds: string[], hours = 24) {
  if (!addressIds.length) return [];
  const since = new Date(Date.now() - hours * 3_600_000);
  return db.select().from(t.ip6Usage).where(and(inArray(t.ip6Usage.addressId, addressIds), gte(t.ip6Usage.hour, since))).orderBy(t.ip6Usage.hour);
}

/** 내 IPv6 한눈에: 서버 주소, 연결, 최근 24시간 트래픽 */
export async function myIp6(userId: string) {
  const addrs = await db.select({ a: t.ip6Addresses, name: t.servers.name, status: t.servers.status }).from(t.ip6Addresses).leftJoin(t.servers, eq(t.servers.id, t.ip6Addresses.serverId)).where(eq(t.ip6Addresses.ownerId, userId)).orderBy(t.servers.name, sql`${t.ip6Addresses.kind} = 'main' desc`, t.ip6Addresses.createdAt);
  const tunnels = await listTunnels(userId);
  const usage = await usageOf(addrs.map((x) => x.a.id));
  return {
    addresses: addrs.map(({ a, name, status }) => ({ ...a, serverName: name, serverStatus: status })),
    tunnels: tunnels.map(({ privateKeyEnc: _p, ...x }) => x),
    usage,
    limits: { extraPerServer: EXTRA_PER_SERVER, tunnels: TUNNELS_PER_USER },
    ptrReady: ptrReady(),
  };
}

// ───────────── 백업 · 복구 ─────────────

/** 백업 내용. ownerId 가 없으면 전체 (대역까지) */
export async function exportBackup(ownerId: string | null) {
  const addresses = await db.select().from(t.ip6Addresses).where(ownerId ? eq(t.ip6Addresses.ownerId, ownerId) : undefined);
  const tunnels = await db.select().from(t.ip6Tunnels).where(ownerId ? eq(t.ip6Tunnels.ownerId, ownerId) : undefined);
  return {
    kind: ownerId ? "user" : "all",
    at: new Date().toISOString(),
    ...(ownerId ? {} : { prefixes: await db.select().from(t.ip6Prefixes) }),
    addresses: addresses.map((a) => ({ address: a.address, serverId: a.serverId, ownerId: a.ownerId, prefixId: a.prefixId, kind: a.kind, label: a.label, ptr: a.ptr, rules: a.rules, openServerPorts: a.openServerPorts })),
    tunnels: tunnels.map((x) => ({ cidr: x.cidr, name: x.name, rules: x.rules, ...(ownerId ? {} : { ownerId: x.ownerId, prefixId: x.prefixId, nodeId: x.nodeId, publicKey: x.publicKey, privateKeyEnc: x.privateKeyEnc }) })),
  };
}

type Backup = Awaited<ReturnType<typeof exportBackup>>;

export async function saveBackup(ownerId: string | null) {
  const data = await exportBackup(ownerId);
  const [row] = await db.insert(t.ip6Backups).values({ ownerId, data }).returning({ id: t.ip6Backups.id, createdAt: t.ip6Backups.createdAt });
  // 최근 14개만 둔다
  const old = await db.select({ id: t.ip6Backups.id }).from(t.ip6Backups).where(ownerId ? eq(t.ip6Backups.ownerId, ownerId) : isNull(t.ip6Backups.ownerId)).orderBy(desc(t.ip6Backups.createdAt)).offset(14);
  if (old.length) await db.delete(t.ip6Backups).where(inArray(t.ip6Backups.id, old.map((o) => o.id)));
  return row!;
}

export async function listBackups(ownerId: string | null) {
  return db.select({ id: t.ip6Backups.id, createdAt: t.ip6Backups.createdAt }).from(t.ip6Backups).where(ownerId ? eq(t.ip6Backups.ownerId, ownerId) : isNull(t.ip6Backups.ownerId)).orderBy(desc(t.ip6Backups.createdAt));
}

/**
 * 복구. 사용자 백업은 지금 가진 주소 · 연결의 이름 · 방화벽 · 역방향 DNS 만 되돌린다 (주소를 새로 받지는 않는다).
 * 전체 백업은 사라진 대역 · 할당도 다시 넣는다 (관리자).
 */
export async function restoreBackup(ownerId: string | null, backupId: string, actorId: string) {
  const b = await db.query.ip6Backups.findFirst({ where: and(eq(t.ip6Backups.id, backupId), ownerId ? eq(t.ip6Backups.ownerId, ownerId) : isNull(t.ip6Backups.ownerId)) });
  if (!b) throw new Error("백업을 찾을 수 없어요.");
  const data = b.data as unknown as Backup & { prefixes?: PrefixRow[] };
  let changed = 0;
  if (!ownerId && data.prefixes) {
    for (const p of data.prefixes) changed += (await db.insert(t.ip6Prefixes).values({ ...p, createdAt: new Date(p.createdAt) }).onConflictDoNothing().returning({ id: t.ip6Prefixes.id })).length;
  }
  for (const a of data.addresses) {
    const cur = await db.query.ip6Addresses.findFirst({ where: eq(t.ip6Addresses.address, a.address) });
    if (cur) {
      if (ownerId && cur.ownerId !== ownerId) continue;
      await db.update(t.ip6Addresses).set({ label: a.label, ptr: a.ptr, rules: a.rules, openServerPorts: a.openServerPorts }).where(eq(t.ip6Addresses.id, cur.id));
      changed++;
    } else if (!ownerId && a.prefixId) {
      const srv = a.serverId ? await db.query.servers.findFirst({ where: eq(t.servers.id, a.serverId), columns: { status: true } }) : null;
      if (a.serverId && (!srv || srv.status === "DELETED")) continue;
      changed += (await db.insert(t.ip6Addresses).values({ address: a.address, prefixId: a.prefixId, ownerId: a.ownerId, serverId: a.serverId, kind: a.kind, label: a.label, ptr: a.ptr, rules: a.rules, openServerPorts: a.openServerPorts }).onConflictDoNothing().returning({ id: t.ip6Addresses.id })).length;
    }
  }
  for (const x of data.tunnels as (Backup["tunnels"][number] & Partial<TunnelRow>)[]) {
    const cur = await db.query.ip6Tunnels.findFirst({ where: eq(t.ip6Tunnels.cidr, x.cidr) });
    if (cur) {
      if (ownerId && cur.ownerId !== ownerId) continue;
      await db.update(t.ip6Tunnels).set({ name: x.name, rules: x.rules }).where(eq(t.ip6Tunnels.id, cur.id));
      changed++;
    } else if (!ownerId && x.ownerId && x.prefixId && x.nodeId && x.publicKey && x.privateKeyEnc) {
      changed += (await db.insert(t.ip6Tunnels).values({ ownerId: x.ownerId, prefixId: x.prefixId, nodeId: x.nodeId, name: x.name, cidr: x.cidr, publicKey: x.publicKey, privateKeyEnc: x.privateKeyEnc, rules: x.rules }).onConflictDoNothing().returning({ id: t.ip6Tunnels.id })).length;
    }
  }
  await logActivity({ userId: actorId, action: "ipv6.restored", meta: { backupId, changed, scope: ownerId ? "user" : "all" } });
  return changed;
}

/** 하루에 한 번: 전체 백업 + 주소를 가진 사람마다 백업, 오래된 트래픽 기록 정리 */
export async function runIp6Backups() {
  const [any] = await db.select({ n: count() }).from(t.ip6Prefixes);
  if (!Number(any?.n)) return 0;
  await saveBackup(null);
  const owners = await db.selectDistinct({ id: t.ip6Addresses.ownerId }).from(t.ip6Addresses).where(isNotNull(t.ip6Addresses.ownerId));
  const towners = await db.selectDistinct({ id: t.ip6Tunnels.ownerId }).from(t.ip6Tunnels);
  const ids = [...new Set([...owners.map((o) => o.id!), ...towners.map((o) => o.id)])];
  for (const id of ids) await saveBackup(id);
  await db.delete(t.ip6Usage).where(sql`${t.ip6Usage.hour} < now() - interval '35 days'`);
  return ids.length + 1;
}
