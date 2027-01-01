// 서버에 주소(도메인) 연결: krl.kr · mine.pub 서브도메인 발급, 사용자 도메인 연결.
// 서버 종류마다 필요한 DNS 레코드가 다르다.
//  - 마인크래프트(자바): A + SRV(_minecraft._tcp) → 포트 없이 "play.krl.kr" 로 접속
//  - TeamSpeak: A + SRV(_ts3._udp) → 포트 없이 접속
//  - 마인크래프트(베드락) · 게임 · 봇 · DB · VPS: A 레코드 → "주소:포트" 로 접속 (SRV 를 지원하지 않는 프로그램들)
//  - 웹 앱: Cloudflare 프록시(HTTPS) 로 연결
// Audefend 게이트웨이를 켜 두면(shieldEdge.ts) 게임 · 봇 · DB 주소는 A 대신 CNAME → 엣지 호스트(join.audest.kr),
// 웹은 CNAME(프록시) → Cloudflare Tunnel. 어느 주소에도 집 서버 IP 가 나오지 않는다.
import { resolve4, resolveSrv, resolveCname } from "node:dns/promises";
import { db, t, eq, and, count, isNotNull } from "@aude/db";
import { cloudflare, subdomainBases, baseFor } from "./cloudflare";
import { hostTaken, dnsTaken, splitSubdomain, RESERVED_SUBS, SUB_RE, HOST_RE } from "./hostnames";
import { pteroClient } from "./pterodactyl";
import { logActivity } from "./activity";
import type { ServerRow } from "./serverOps";
import { gatewaysActive, onlineGatewayIps } from "./shield";
import { edgeHost, purposeHost, tunnelTarget } from "./shieldEdge";
import { forgetRecords, syncAaaa, agentFresh } from "./ipv6";

/** 계정 하나가 만들 수 있는 서브도메인 수 */
export const MAX_SUBDOMAINS = Number(process.env.MAX_SUBDOMAINS ?? 10);

export type ConnectKind = "minecraft" | "bedrock" | "teamspeak" | "web" | "tcp";
export type DnsRec = { type: "A" | "CNAME" | "SRV"; name: string; value: string; port?: number; target?: string };
/** DNS 가 가리킬 곳: ip (A) 또는 cname (게이트웨이 엣지) */
export type Target = { ip: string; port: number; cname?: string };

/** 서버의 실제 접속 주소 (노드 IP + 기본 포트). mc-shield 도 이 함수로 목적지를 찾는다 */
export async function serverEndpoint(server: ServerRow): Promise<{ ip: string; port: number }> {
  if (server.backend === "LXC") {
    if (!server.lxcIp) throw new Error("컨테이너 IP 가 없어요.");
    return { ip: server.lxcIp, port: 0 };
  }
  const allocs = await pteroClient.allocations(server.pteroIdentifier!);
  const def = allocs.find((a) => a.is_default) ?? allocs[0];
  if (!def) throw new Error("할당된 포트가 없어요.");
  const node = server.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId) }) : null;
  const ip = node?.publicIp ?? def.ip_alias ?? def.ip;
  return { ip, port: def.port };
}

/** 모든 서버에 기본으로 주는 접속 호스트. 노드에 지정한 호스트 → DEFAULT_CONNECT_HOST → join.audest.kr */
export function defaultHost(node?: { publicHost: string | null } | null): string {
  return node?.publicHost?.trim() || process.env.DEFAULT_CONNECT_HOST?.trim() || "join.audest.kr";
}

/** 기본 접속 주소: join.audest.kr:포트 (포트가 없는 VPS 는 호스트만). 게이트웨이가 있으면 엣지 호스트 */
export async function defaultAddress(server: ServerRow): Promise<string | null> {
  const ep = await serverEndpoint(server).catch(() => null);
  if (!ep) return null;
  // 자동으로 붙인 주소(name.mine.pub · name.krl.kr)가 있으면 그 주소를 먼저 보여 준다
  const sd = await db.query.domains.findFirst({ where: and(eq(t.domains.serverId, server.id), eq(t.domains.type, "SUBDOMAIN")) });
  if (sd) return connectAddress(await connectKind(server), sd.hostname, ep.port);
  const node = server.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId) }) : null;
  const host = server.category !== "APP" && (await gatewaysActive().catch(() => false)) ? purposeHost(server.category) : defaultHost(node);
  return host;
}

/** mc-shield 를 쓰면 마인크래프트(자바) 주소는 실드로 향하게 한다 (MC_SHIELD_IP 설정 시) */
export function shieldEndpoint(): { ip: string; port: number } | null {
  const ip = process.env.MC_SHIELD_IP?.trim();
  return ip ? { ip, port: Number(process.env.MC_SHIELD_PORT ?? 25565) } : null;
}

/** 서버 종류 → 연결 방식 */
export async function connectKind(server: ServerRow): Promise<ConnectKind> {
  if (server.category === "MINECRAFT") {
    const egg = server.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, server.eggId) }) : null;
    return egg?.variant === "bedrock" ? "bedrock" : "minecraft";
  }
  if (server.category === "VOICE") return "teamspeak";
  if (server.category === "APP") return "web";
  return "tcp";
}

/**
 * DNS 가 가리킬 곳
 *  - 게이트웨이가 있으면 (웹 말고) 엣지 호스트로 CNAME. 포트는 서버 포트 그대로 (게이트웨이가 같은 번호로 받음)
 *  - 없으면 예전처럼 노드 IP (마크 자바는 MC_SHIELD_IP 가 있으면 실드)
 */
export async function connectTarget(server: ServerRow, kind: ConnectKind): Promise<Target> {
  const ep = await serverEndpoint(server);
  if (kind !== "web" && (await gatewaysActive().catch(() => false))) return { ...ep, cname: edgeHost() };
  const shield = kind === "minecraft" ? shieldEndpoint() : null;
  return shield ?? ep;
}

const SRV_SERVICE: Partial<Record<ConnectKind, string>> = { minecraft: "_minecraft._tcp", teamspeak: "_ts3._udp" };

/** 이 주소에 필요한 DNS 레코드 (cname 이 있으면 A 대신 CNAME, SRV 대상도 그 이름) */
export function plannedRecords(kind: ConnectKind, host: string, ip: string, port: number, cname?: string): DnsRec[] {
  const recs: DnsRec[] = [cname ? { type: "CNAME", name: host, value: cname } : { type: "A", name: host, value: ip }];
  const svc = SRV_SERVICE[kind];
  const target = cname ?? host;
  if (svc && port) recs.push({ type: "SRV", name: `${svc}.${host}`, value: `0 5 ${port} ${target}`, port, target });
  return recs;
}

/** 서브도메인 레코드 만들기 (웹은 터널이 있으면 터널로) → 레코드 ID 들 */
/**
 * IPv4 · IPv6 를 같은 이름으로: 서버의 IPv6 가 실제로 들어오는 상태면(노드 에이전트가 살아 있음) 그 주소.
 * 게이트웨이를 쓸 때는 CNAME 대신 게이트웨이 IPv4 들(A)과 서버 IPv6(AAAA)를 함께 둔다 (CNAME 과 AAAA 는 함께 못 둔다).
 */
async function dualStack(server: ServerRow): Promise<{ v6: string; v4: string[] } | null> {
  if (!server.nodeId || server.category === "APP" || !(await gatewaysActive().catch(() => false))) return null;
  const a = await db.query.ip6Addresses.findFirst({ where: and(eq(t.ip6Addresses.serverId, server.id), eq(t.ip6Addresses.kind, "main")) });
  const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId), columns: { ip6AgentAt: true } });
  if (!a || !agentFresh(node)) return null;
  const v4 = [...new Set(await onlineGatewayIps().catch(() => [] as string[]))].filter((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x)).sort();
  return v4.length ? { v6: a.address, v4 } : null;
}

async function createRecords(server: ServerRow, hostname: string, base: string): Promise<string[]> {
  const kind = await connectKind(server);
  const ids: string[] = [];
  try {
    const dual = kind === "web" ? null : await dualStack(server);
    if (dual) {
      const { port } = await connectTarget(server, kind);
      for (const ip of dual.v4) ids.push((await cloudflare.createRecord({ type: "A", name: hostname, content: ip, proxied: false }, base)).id);
      const aaaa = await cloudflare.createRecord({ type: "AAAA", name: hostname, content: dual.v6, proxied: false }, base);
      ids.push(aaaa.id);
      await db.update(t.ip6Addresses).set({ aaaaRecordId: aaaa.id }).where(and(eq(t.ip6Addresses.serverId, server.id), eq(t.ip6Addresses.kind, "main")));
      const svc = SRV_SERVICE[kind];
      if (svc && port) ids.push((await cloudflare.createRecord({ type: "SRV", name: `${svc}.${hostname}`, data: { priority: 0, weight: 5, port, target: hostname } }, base)).id);
      return ids;
    }
    if (kind === "web") {
      const tunnel = tunnelTarget();
      if (tunnel) ids.push((await cloudflare.createRecord({ type: "CNAME", name: hostname, content: tunnel, proxied: true }, base)).id);
      else ids.push(...(await cloudflare.createWebSubdomain(hostname.slice(0, -(base.length + 1)), (await serverEndpoint(server)).ip, base)));
    } else {
      const { ip, port, cname } = await connectTarget(server, kind);
      for (const r of plannedRecords(kind, hostname, ip, port, cname)) {
        const rec = r.type === "SRV"
          ? await cloudflare.createRecord({ type: "SRV", name: r.name, data: { priority: 0, weight: 5, port: r.port, target: r.target } }, base)
          : await cloudflare.createRecord({ type: r.type, name: r.name, content: r.value, proxied: false }, base);
        ids.push(rec.id);
      }
    }
  } catch (e) {
    for (const id of ids) await cloudflare.deleteRecord(id).catch(() => undefined);
    throw e;
  }
  return ids;
}

/** 서브도메인의 첫 레코드가 지금 어떠해야 하는지 (엣지 · 터널로 옮길 때 비교용) */
export async function desiredFirstRecord(server: ServerRow): Promise<{ type: string; content: string; proxied: boolean }> {
  const kind = await connectKind(server);
  if (kind === "web") {
    const tunnel = tunnelTarget();
    return tunnel ? { type: "CNAME", content: tunnel, proxied: true } : { type: "A", content: (await serverEndpoint(server)).ip, proxied: true };
  }
  const dual = await dualStack(server);
  if (dual) return { type: "A", content: dual.v4[0]!, proxied: false };
  const { ip, cname } = await connectTarget(server, kind);
  return cname ? { type: "CNAME", content: cname, proxied: false } : { type: "A", content: ip, proxied: false };
}

/** 게이트웨이 IPv4 가 바뀌면: 게이트웨이 IP 를 직접 적어 둔 이름(IPv4 · IPv6 같이 쓰는 이름)을 다시 맞춘다 */
export async function resyncDualNames(limit = 300) {
  const rows = await db.select({ d: t.domains }).from(t.domains)
    .innerJoin(t.servers, eq(t.servers.id, t.domains.serverId))
    .innerJoin(t.ip6Addresses, and(eq(t.ip6Addresses.serverId, t.servers.id), eq(t.ip6Addresses.kind, "main")))
    .where(and(eq(t.domains.type, "SUBDOMAIN"), eq(t.servers.status, "ACTIVE"), isNotNull(t.ip6Addresses.aaaaRecordId))).limit(limit);
  let n = 0;
  for (const { d } of rows) { try { await reissueSubdomain(d.id, { skipAaaa: true }); n++; } catch { /* 다음 차례에 */ } }
  return n;
}

/** 서브도메인 레코드를 지금 설정대로 다시 만든다 (새 것을 먼저 만들고 옛 것을 지움 = 끊김 최소) */
export async function reissueSubdomain(domainId: string, opts: { skipAaaa?: boolean } = {}) {
  const d = await db.query.domains.findFirst({ where: eq(t.domains.id, domainId) });
  if (!d || d.type !== "SUBDOMAIN") return;
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, d.serverId) });
  if (!server) return;
  const base = subdomainBases().find((b) => d.hostname.endsWith(`.${b}`));
  if (!base) return;
  const old = d.cfRecordIds;
  // 같은 이름에 A 와 CNAME 은 함께 있을 수 없어서, 첫 레코드(A/CNAME)는 지우고 만든다
  for (const id of old) await cloudflare.deleteRecord(id).catch(() => undefined);
  await forgetRecords(old);
  const ids = await createRecords(server, d.hostname, base);
  await db.update(t.domains).set({ cfRecordIds: ids }).where(eq(t.domains.id, d.id));
  if (!opts.skipAaaa) await syncAaaa(server.id).catch(() => undefined);
}

/** 사용자가 게임/프로그램에 입력할 접속 주소 */
/** 보여 줄 접속 주소: 이름만 (포트는 붙이지 않는다. 마크 자바 · 팀스피크는 SRV 로, 그 밖은 포트 칸을 따로 보여 준다) */
export function connectAddress(kind: ConnectKind, host: string, _port: number): string {
  return kind === "web" ? `https://${host}` : host;
}

async function serverSubdomainCount(serverId: string) {
  const [r] = await db.select({ n: count() }).from(t.domains).where(and(eq(t.domains.serverId, serverId), eq(t.domains.type, "SUBDOMAIN")));
  return r?.n ?? 0;
}

/** 서브도메인 발급 (DNS 자동 등록). 도메인은 서버 종류로 정해진다 (baseFor). auto 는 서버를 만들 때 자동으로 주는 주소라 개수에 넣지 않는다 */
export async function createSubdomain(server: ServerRow, input: string, actorId: string | null, baseArg?: string, auto = false) {
  const own = baseFor(server.category), { sub, base } = splitSubdomain(input, baseArg ?? own);
  // 이름을 바꿀 때(auto)는 예전에 받은 도메인을 그대로 쓴다
  if (!auto && base !== own) throw new Error(`이 서버의 주소는 .${own} 으로 만들 수 있어요.`);
  if (!SUB_RE.test(sub) || RESERVED_SUBS.has(sub)) throw new Error("사용할 수 없는 이름이에요. 영문 소문자·숫자·- 로 3자 이상.");
  // 서버마다 접속 주소(자동으로 받은 것 포함) 10개까지
  if (!auto && (await serverSubdomainCount(server.id)) >= MAX_SUBDOMAINS) throw new Error(`접속 주소는 서버마다 ${MAX_SUBDOMAINS}개까지 만들 수 있어요.`);
  const hostname = `${sub}.${base}`;
  if ((await hostTaken(hostname)) || (await dnsTaken(hostname, base))) throw new Error("이미 쓰고 있는 주소예요.");
  const kind = await connectKind(server);
  const ids = await createRecords(server, hostname, base);
  const [d] = await db.insert(t.domains).values({ serverId: server.id, type: "SUBDOMAIN", hostname, cfRecordIds: ids, verified: true, sslStatus: kind === "web" ? "active" : null }).returning();
  await logActivity({ serverId: server.id, userId: actorId, action: "domain.subdomain_created", meta: { hostname, kind, auto } });
  return d!;
}

/** 쓸 수 있는 이름인지 미리 보기. 안 되면 이유 */
export async function checkSubdomain(input: string, baseArg?: string): Promise<{ hostname: string; reason: string | null }> {
  const { sub, base } = splitSubdomain(input, baseArg), hostname = `${sub}.${base}`;
  if (!SUB_RE.test(sub) || sub.length < 3) return { hostname, reason: "영문 소문자 · 숫자 · - 로 3자 이상 적어 주세요." };
  if (RESERVED_SUBS.has(sub)) return { hostname, reason: "쓸 수 없는 이름이에요." };
  return { hostname, reason: (await hostTaken(hostname)) || (await dnsTaken(hostname, base)) ? "이미 쓰고 있는 주소예요." : null };
}

/** 서버 이름에서 주소 이름 만들기: "My Bot!" → "my-bot". 영문이 없으면 빈 값 */
export function slugOf(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
}

/** 서버를 만들 때 주소를 자동으로 붙이는지. AUTO_SUBDOMAIN_BASE=off 로 끈다 */
const autoOn = () => process.env.AUTO_SUBDOMAIN_BASE?.trim().toLowerCase() !== "off";

/**
 * 서버를 만들면 주소를 자동으로 붙인다 (마크는 name.mine.pub, 나머지는 name.krl.kr). 이름이 겹치면 뒤에 글자를 붙인다.
 * 마인크래프트(자바)는 SRV 가 있어 포트 없이 접속된다. 실패해도 서버 만들기는 그대로 둔다.
 */
export async function autoSubdomain(server: ServerRow) {
  if (!autoOn() || !process.env.CF_API_TOKEN) return null;
  const base = baseFor(server.category);
  const has = await db.query.domains.findFirst({ where: and(eq(t.domains.serverId, server.id), eq(t.domains.type, "SUBDOMAIN")) });
  if (has) return has;
  const slug = slugOf(server.name);
  const tail = () => Math.random().toString(36).slice(2, 6);
  const tries = [slug.length >= 3 && !RESERVED_SUBS.has(slug) ? slug : "", ...Array.from({ length: 4 }, () => `${slug.length >= 3 ? slug : "srv"}-${tail()}`)].filter(Boolean);
  for (const sub of tries) {
    if (!SUB_RE.test(sub) || (await hostTaken(`${sub}.${base}`)) || (await dnsTaken(`${sub}.${base}`, base))) continue;
    return createSubdomain(server, sub, null, base, true);
  }
  return null;
}

/**
 * 내 도메인 연결.
 *  - 웹 앱: Cloudflare for SaaS (CNAME + SSL 자동)
 *  - 그 밖: 사용자가 자기 DNS 에 A(+SRV) 레코드를 넣고, "연결 확인"으로 실제 DNS 를 조회해 확인한다.
 */
export async function addCustomDomain(server: ServerRow, hostname: string, actorId: string) {
  hostname = hostname.toLowerCase().trim().replace(/\.$/, "");
  if (!HOST_RE.test(hostname)) throw new Error("올바른 도메인이 아니에요. 예: play.example.com");
  if (subdomainBases().some((b) => hostname === b || hostname.endsWith(`.${b}`))) throw new Error("krl.kr · mine.pub 주소는 서브도메인으로 만들어 주세요.");
  if (await hostTaken(hostname)) throw new Error("이미 등록된 도메인이에요.");
  const kind = await connectKind(server);

  if (kind === "web") {
    const ch = await cloudflare.createCustomHostname(hostname);
    const [d] = await db.insert(t.domains).values({ serverId: server.id, type: "CUSTOM", hostname, cfCustomHostId: ch.id, sslStatus: ch.ssl.status }).returning();
    await logActivity({ serverId: server.id, userId: actorId, action: "domain.custom_added", meta: { hostname, kind } });
    const records: DnsRec[] = [{ type: "CNAME", name: hostname, value: cloudflare.cnameTarget() }];
    if (ch.ownership_verification) records.push({ type: "CNAME", name: ch.ownership_verification.name, value: ch.ownership_verification.value });
    return { domain: d!, records };
  }

  const { ip, port, cname } = await connectTarget(server, kind);
  const [d] = await db.insert(t.domains).values({ serverId: server.id, type: "CUSTOM", hostname, verified: false }).returning();
  await logActivity({ serverId: server.id, userId: actorId, action: "domain.custom_added", meta: { hostname, kind } });
  return { domain: d!, records: plannedRecords(kind, hostname, ip, port, cname) };
}

export type DnsCheck = { record: DnsRec; ok: boolean; found: string };

/** 내 도메인이 실제로 우리 서버를 가리키는지 DNS 를 조회해 확인 */
export async function verifyDnsRecords(records: DnsRec[]): Promise<DnsCheck[]> {
  const out: DnsCheck[] = [];
  for (const r of records) {
    if (r.type === "A") {
      const ips = await resolve4(r.name).catch(() => [] as string[]);
      out.push({ record: r, ok: ips.includes(r.value), found: ips.join(", ") || "없음" });
    } else if (r.type === "CNAME") {
      // CNAME 이 그대로 보이거나, 적어도 같은 IP 로 풀리면 통과
      const names = await resolveCname(r.name).catch(() => [] as string[]);
      const [mine, want] = await Promise.all([resolve4(r.name).catch(() => [] as string[]), resolve4(r.value).catch(() => [] as string[])]);
      const ok = names.some((n) => n.replace(/\.$/, "").toLowerCase() === r.value) || (mine.length > 0 && mine.every((x) => want.includes(x)));
      out.push({ record: r, ok, found: names.join(", ") || mine.join(", ") || "없음" });
    } else if (r.type === "SRV") {
      const srv = await resolveSrv(r.name).catch(() => []);
      const want = await resolve4(r.target!).catch(() => [] as string[]);
      let ok = false;
      for (const s of srv) {
        if (s.port !== r.port) continue;
        const ips = await resolve4(s.name).catch(() => [] as string[]);
        if (ips.some((x) => want.includes(x))) ok = true;
      }
      out.push({ record: r, ok, found: srv.map((s) => `${s.priority} ${s.weight} ${s.port} ${s.name}`).join(", ") || "없음" });
    }
  }
  return out;
}

/** 연결 상태 새로고침: 웹은 Cloudflare SSL 상태, 그 밖은 실제 DNS 조회 */
export async function refreshCustomDomain(domainId: string) {
  const d = await db.query.domains.findFirst({ where: eq(t.domains.id, domainId) });
  if (!d) throw new Error("도메인을 찾을 수 없어요.");
  if (d.cfCustomHostId) {
    const ch = await cloudflare.getCustomHostname(d.cfCustomHostId);
    const verified = ch.status === "active" && ch.ssl.status === "active";
    const [u] = await db.update(t.domains).set({ sslStatus: ch.ssl.status, verified }).where(eq(t.domains.id, domainId)).returning();
    return { domain: u!, checks: [] as DnsCheck[] };
  }
  if (d.type !== "CUSTOM") return { domain: d, checks: [] as DnsCheck[] };
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, d.serverId) });
  if (!server) throw new Error("서버를 찾을 수 없어요.");
  const kind = await connectKind(server);
  const { ip, port, cname } = await connectTarget(server, kind);
  const checks = await verifyDnsRecords(plannedRecords(kind, d.hostname, ip, port, cname));
  const verified = checks.length > 0 && checks.every((c) => c.ok);
  const [u] = await db.update(t.domains).set({ verified }).where(eq(t.domains.id, domainId)).returning();
  return { domain: u!, checks };
}

export async function removeDomain(domainId: string, actorId: string) {
  const d = await db.query.domains.findFirst({ where: eq(t.domains.id, domainId) });
  if (!d) return;
  for (const id of d.cfRecordIds) await cloudflare.deleteRecord(id).catch(() => undefined);
  if (d.cfCustomHostId) await cloudflare.deleteCustomHostname(d.cfCustomHostId).catch(() => undefined);
  await forgetRecords(d.cfRecordIds);
  await db.delete(t.domains).where(eq(t.domains.id, domainId));
  // 다른 서브도메인이 남아 있으면 그쪽에 AAAA 를 옮겨 붙인다
  await syncAaaa(d.serverId).catch(() => undefined);
  await logActivity({ serverId: d.serverId, userId: actorId, action: "domain.removed", meta: { hostname: d.hostname } });
}

/**
 * 서버 주소 이름 바꾸기: name.mine.pub → new.mine.pub.
 * 새 주소를 먼저 만들고(DNS 포함) 옛 주소를 지운다. 계정 개수 제한에는 넣지 않는다.
 */
export async function renameSubdomain(server: ServerRow, domainId: string, input: string, actorId: string) {
  const old = await db.query.domains.findFirst({ where: and(eq(t.domains.id, domainId), eq(t.domains.serverId, server.id)) });
  if (!old || old.type !== "SUBDOMAIN") throw new Error("이름을 바꿀 수 있는 주소가 아니에요.");
  const base = old.hostname.split(".").slice(1).join(".");
  const sub = input.toLowerCase().trim().replace(new RegExp(`\\.${base.replace(/\./g, "\\.")}$`), "");
  if (`${sub}.${base}` === old.hostname) return old;
  const d = await createSubdomain(server, sub, actorId, base, true);
  await removeDomain(old.id, actorId);
  return d;
}
