// 서버에 주소(도메인) 연결: krl.kr · mine.pub 서브도메인 발급, 사용자 도메인 연결.
// 서버 종류마다 필요한 DNS 레코드가 다르다.
//  - 마인크래프트(자바): A + SRV(_minecraft._tcp) → 포트 없이 "play.krl.kr" 로 접속
//  - TeamSpeak: A + SRV(_ts3._udp) → 포트 없이 접속
//  - 마인크래프트(베드락) · 게임 · 봇 · DB · VPS: A 레코드 → "주소:포트" 로 접속 (SRV 를 지원하지 않는 프로그램들)
//  - 웹 앱: Cloudflare 프록시(HTTPS) 로 연결
import { resolve4, resolveSrv } from "node:dns/promises";
import { db, t, eq, and, count } from "@aude/db";
import { cloudflare, subdomainBases } from "./cloudflare";
import { hostTaken, splitSubdomain, RESERVED_SUBS, SUB_RE, HOST_RE } from "./hostnames";
import { pteroClient } from "./pterodactyl";
import { logActivity } from "./activity";
import type { ServerRow } from "./serverOps";

/** 계정 하나가 만들 수 있는 서브도메인 수 */
export const MAX_SUBDOMAINS = Number(process.env.MAX_SUBDOMAINS ?? 10);

export type ConnectKind = "minecraft" | "bedrock" | "teamspeak" | "web" | "tcp";
export type DnsRec = { type: "A" | "CNAME" | "SRV"; name: string; value: string; port?: number; target?: string };

/** 서버의 실제 접속 주소 (노드 IP + 기본 포트). mc-shield 도 이 함수로 목적지를 찾는다 */
export async function serverEndpoint(server: ServerRow): Promise<{ ip: string; port: number }> {
  if (server.backend === "LXC") {
    if (!server.lxcIp) throw new Error("컨테이너 IP 가 없습니다.");
    return { ip: server.lxcIp, port: 0 };
  }
  const allocs = await pteroClient.allocations(server.pteroIdentifier!);
  const def = allocs.find((a) => a.is_default) ?? allocs[0];
  if (!def) throw new Error("할당된 포트가 없습니다.");
  const node = server.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId) }) : null;
  const ip = node?.publicIp ?? def.ip_alias ?? def.ip;
  return { ip, port: def.port };
}

/** 모든 서버에 기본으로 주는 접속 호스트. 노드에 지정한 호스트 → DEFAULT_CONNECT_HOST → play.audest.me */
export function defaultHost(node?: { publicHost: string | null } | null): string {
  return node?.publicHost?.trim() || process.env.DEFAULT_CONNECT_HOST?.trim() || "play.audest.me";
}

/** 기본 접속 주소: play.audest.me:포트 (포트가 없는 VPS 는 호스트만) */
export async function defaultAddress(server: ServerRow): Promise<string | null> {
  const ep = await serverEndpoint(server).catch(() => null);
  if (!ep) return null;
  const node = server.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId) }) : null;
  const host = defaultHost(node);
  return ep.port ? `${host}:${ep.port}` : host;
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

/** DNS 가 가리킬 곳 (마크 자바는 실드가 있으면 실드) */
export async function connectTarget(server: ServerRow, kind: ConnectKind) {
  const ep = await serverEndpoint(server);
  const shield = kind === "minecraft" ? shieldEndpoint() : null;
  return shield ?? ep;
}

const SRV_SERVICE: Partial<Record<ConnectKind, string>> = { minecraft: "_minecraft._tcp", teamspeak: "_ts3._udp" };

/** 이 주소에 필요한 DNS 레코드 */
export function plannedRecords(kind: ConnectKind, host: string, ip: string, port: number): DnsRec[] {
  const recs: DnsRec[] = [{ type: "A", name: host, value: ip }];
  const svc = SRV_SERVICE[kind];
  if (svc && port) recs.push({ type: "SRV", name: `${svc}.${host}`, value: `0 5 ${port} ${host}`, port, target: host });
  return recs;
}

/** 사용자가 게임/프로그램에 입력할 접속 주소 */
export function connectAddress(kind: ConnectKind, host: string, port: number): string {
  if (kind === "web") return `https://${host}`;
  if (SRV_SERVICE[kind] || !port) return host;
  return `${host}:${port}`;
}

async function subdomainCount(ownerId: string) {
  const [r] = await db.select({ n: count() }).from(t.domains).innerJoin(t.servers, eq(t.servers.id, t.domains.serverId))
    .where(and(eq(t.servers.ownerId, ownerId), eq(t.domains.type, "SUBDOMAIN")));
  return r?.n ?? 0;
}

/** krl.kr · mine.pub 서브도메인 발급 (DNS 자동 등록) */
export async function createSubdomain(server: ServerRow, input: string, actorId: string, baseArg?: string) {
  const { sub, base } = splitSubdomain(input, baseArg);
  if (!SUB_RE.test(sub) || RESERVED_SUBS.has(sub)) throw new Error("사용할 수 없는 이름이에요. 영문 소문자·숫자·- 로 3자 이상.");
  if ((await subdomainCount(server.ownerId)) >= MAX_SUBDOMAINS) throw new Error(`서브도메인은 계정당 ${MAX_SUBDOMAINS}개까지 만들 수 있어요.`);
  const hostname = `${sub}.${base}`;
  if (await hostTaken(hostname)) throw new Error("이미 쓰고 있는 주소예요.");
  const kind = await connectKind(server);
  const { ip, port } = await connectTarget(server, kind);

  const ids: string[] = [];
  try {
    if (kind === "web") {
      ids.push(...(await cloudflare.createWebSubdomain(sub, ip, base)));
    } else {
      for (const r of plannedRecords(kind, hostname, ip, port)) {
        const rec = r.type === "SRV"
          ? await cloudflare.createRecord({ type: "SRV", name: r.name, data: { priority: 0, weight: 5, port: r.port, target: r.target } }, base)
          : await cloudflare.createRecord({ type: "A", name: r.name, content: r.value, proxied: false }, base);
        ids.push(rec.id);
      }
    }
  } catch (e) {
    for (const id of ids) await cloudflare.deleteRecord(id).catch(() => undefined);
    throw e;
  }
  const [d] = await db.insert(t.domains).values({ serverId: server.id, type: "SUBDOMAIN", hostname, cfRecordIds: ids, verified: true, sslStatus: kind === "web" ? "active" : null }).returning();
  await logActivity({ serverId: server.id, userId: actorId, action: "domain.subdomain_created", meta: { hostname, kind } });
  return d!;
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

  const { ip, port } = await connectTarget(server, kind);
  const [d] = await db.insert(t.domains).values({ serverId: server.id, type: "CUSTOM", hostname, verified: false }).returning();
  await logActivity({ serverId: server.id, userId: actorId, action: "domain.custom_added", meta: { hostname, kind } });
  return { domain: d!, records: plannedRecords(kind, hostname, ip, port) };
}

export type DnsCheck = { record: DnsRec; ok: boolean; found: string };

/** 내 도메인이 실제로 우리 서버를 가리키는지 DNS 를 조회해 확인 */
export async function verifyDnsRecords(records: DnsRec[]): Promise<DnsCheck[]> {
  const out: DnsCheck[] = [];
  for (const r of records) {
    if (r.type === "A") {
      const ips = await resolve4(r.name).catch(() => [] as string[]);
      out.push({ record: r, ok: ips.includes(r.value), found: ips.join(", ") || "없음" });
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
  const { ip, port } = await connectTarget(server, kind);
  const checks = await verifyDnsRecords(plannedRecords(kind, d.hostname, ip, port));
  const verified = checks.length > 0 && checks.every((c) => c.ok);
  const [u] = await db.update(t.domains).set({ verified }).where(eq(t.domains.id, domainId)).returning();
  return { domain: u!, checks };
}

export async function removeDomain(domainId: string, actorId: string) {
  const d = await db.query.domains.findFirst({ where: eq(t.domains.id, domainId) });
  if (!d) return;
  for (const id of d.cfRecordIds) await cloudflare.deleteRecord(id).catch(() => undefined);
  if (d.cfCustomHostId) await cloudflare.deleteCustomHostname(d.cfCustomHostId).catch(() => undefined);
  await db.delete(t.domains).where(eq(t.domains.id, domainId));
  await logActivity({ serverId: d.serverId, userId: actorId, action: "domain.removed", meta: { hostname: d.hostname } });
}
